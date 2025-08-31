#!/usr/bin/env node

const Config = require('./core/config');
const Logger = require('./utils/logger');
const GmailCreator = require('./core/gmail-creator');
const path = require('path');
const fs = require('fs-extra');

class GmailCreatorCLI {
  constructor() {
    this.config = null;
    this.logger = null;
    this.gmailCreator = null;
  }

  async run() {
    try {
      console.log('🚀 Gmail Account Creator - Internet Cafe Automation');
      console.log('================================================\n');

      // Handle special commands first
      const args = process.argv.slice(2);

      // Initialize configuration
      this.config = new Config();
      this.logger = new Logger(this.config.config);
      
      this.logger.info('Starting Gmail Account Creator CLI');

      // Validate configuration
      const validation = this.config.validate();
      if (!validation.isValid) {
        this.logger.error('Configuration validation failed');
        validation.errors.forEach(error => console.error(`❌ ${error}`));
        process.exit(1);
      }

      // Display configuration summary
      this.displayConfigSummary();

      // Initialize Gmail Creator
      this.gmailCreator = new GmailCreator(this.config, this.logger);
      await this.gmailCreator.initialize();

      // Get target count from args or config
      const targetCount = this.getTargetCount();
      
      console.log(`\n🎯 Target: ${targetCount} Gmail accounts`);
      console.log(`📁 Output: ${this.config.get('output.csvPath')}`);
      console.log(`⏱️  Estimated time: ${this.estimateTime(targetCount)} hours\n`);

      // Confirm before starting
      if (!await this.confirmStart()) {
        console.log('Operation cancelled by user.');
        process.exit(0);
      }

      // Start account creation
      console.log('🔄 Starting account creation...\n');
      
      const startTime = Date.now();
      const result = await this.gmailCreator.createAccounts(targetCount, (progress) => {
        this.displayProgress(progress);
      });

      const endTime = Date.now();
      const duration = (endTime - startTime) / 1000 / 60; // minutes

      // Display results
      this.displayResults(result, duration, targetCount);

    } catch (error) {
      this.logger.error('CLI execution failed:', error);
      console.error(`\n❌ Error: ${error.message}`);
      process.exit(1);
    }
  }

  displayConfigSummary() {
    console.log('📋 Configuration Summary:');
    console.log(`   Target Accounts: ${this.config.get('targetAccountCount')}`);
    console.log(`   Batch Size: ${this.config.get('batchSize')}`);
    console.log(`   Delay Between Accounts: ${this.config.get('delayBetweenAccounts')}ms`);
    console.log(`   Profile Aging: ${this.config.get('profileAgingDays')} days`);
    console.log(`   Output Format: ${this.config.get('output.format')}`);
  }

  getTargetCount() {
    const args = process.argv.slice(2);
    const countArg = args.find(arg => arg.startsWith('--count='));
    
    if (countArg) {
      const count = parseInt(countArg.split('=')[1]);
      if (count && count >= 2000) {
        return count;
      } else {
        console.warn('⚠️  Count must be at least 2000. Using default.');
      }
    }
    
    return this.config.get('targetAccountCount');
  }

  estimateTime(targetCount) {
    // Estimate 20 accounts per hour (conservative)
    const accountsPerHour = 20;
    return Math.ceil(targetCount / accountsPerHour);
  }

  async confirmStart() {
    // In CLI mode, we'll auto-confirm for automation
    const args = process.argv.slice(2);
    if (args.includes('--auto-confirm') || args.includes('-y')) {
      return true;
    }

    // For interactive mode, we'd need a confirmation prompt
    // For now, auto-confirm in CLI mode
    console.log('⚠️  Use --auto-confirm or -y flag to skip confirmation');
    return true;
  }

  displayProgress(progress) {
    const percentage = progress.percentage.toFixed(1);
    const progressBar = this.createProgressBar(progress.percentage);
    
    // Clear previous line and display progress
    process.stdout.clearLine(0);
    process.stdout.cursorTo(0);
    process.stdout.write(`${progressBar} ${percentage}% (${progress.current}/${progress.total}) - Latest: ${progress.recentAccount}`);
  }

  createProgressBar(percentage, length = 40) {
    const filled = Math.round((percentage / 100) * length);
    const empty = length - filled;
    return `[${'█'.repeat(filled)}${' '.repeat(empty)}]`;
  }

  displayResults(result, durationMinutes, targetCount) {
    console.log('\n\n📊 Creation Results:');
    console.log('===================');
    console.log(`✅ Successfully Created: ${result.successCount} accounts`);
    console.log(`❌ Failed: ${result.failureCount} accounts`);
    console.log(`📈 Success Rate: ${((result.successCount / targetCount) * 100).toFixed(1)}%`);
    console.log(`⏱️  Total Time: ${durationMinutes.toFixed(1)} minutes`);
    console.log(`⚡ Rate: ${(result.successCount / durationMinutes * 60).toFixed(1)} accounts/hour`);
    console.log(`💾 CSV File: ${result.csvPath}`);
    
    if (result.successCount >= 2000) {
      console.log('\n🎉 SUCCESS: Minimum 2000 accounts created!');
      console.log('🚀 Your accounts are ready for internet cafe deployment.');
    } else {
      console.log('\n⚠️  WARNING: Less than 2000 accounts created.');
      console.log('   Consider running the process again to reach the minimum requirement.');
    }

    // Display CSV format reminder
    console.log('\n📋 CSV Format (email,password):');
    console.log('   Each line contains: email@gmail.com,password123');
    console.log('   Ready for direct integration with your deployment system.');
  }

  // Handle graceful shutdown
  setupSignalHandlers() {
    const gracefulShutdown = async (signal) => {
      console.log(`\n\n🛑 Received ${signal}. Initiating graceful shutdown...`);
      
      if (this.gmailCreator) {
        try {
          await this.gmailCreator.stop();
          await this.gmailCreator.cleanup();
          
          // Export any created accounts
          const stats = this.gmailCreator.getStats();
          if (stats.accountsCreated > 0) {
            console.log(`💾 Exporting ${stats.accountsCreated} created accounts...`);
            await this.gmailCreator.exportToCSV();
            console.log('✅ Accounts exported successfully.');
          }
        } catch (error) {
          console.error('⚠️  Cleanup error:', error.message);
        }
      }
      
      console.log('👋 Shutdown complete.');
      process.exit(0);
    };

    process.on('SIGINT', () => gracefulShutdown('SIGINT'));
    process.on('SIGTERM', () => gracefulShutdown('SIGTERM'));
  }

  displayHelp() {
    console.log(`
Gmail Account Creator CLI - Usage:

node src/cli.js [options]

Options:
  --count=N          Number of accounts to create (minimum 2000)
  --auto-confirm     Skip confirmation prompt
  -y                 Skip confirmation prompt (alias)
  --help             Show this help message

Examples:
  node src/cli.js --count=3000 --auto-confirm
  npm run create-accounts
  
Configuration:
  Edit .env file to customize delays and output options.
  
Requirements:
  - Stable internet connection
  - 8GB+ RAM recommended for 2000+ accounts
  
Output:
  CSV file with format: email,password
  Ready for internet cafe deployment systems.
`);
  }

}

// CLI entry point
if (require.main === module) {
  const args = process.argv.slice(2);
  
  if (args.includes('--help') || args.includes('-h')) {
    const cli = new GmailCreatorCLI();
    cli.displayHelp();
    process.exit(0);
  }

  
  const cli = new GmailCreatorCLI();
  cli.setupSignalHandlers();
  
  cli.run().catch((error) => {
    console.error('\n💥 Fatal Error:', error.message);
    process.exit(1);
  });
}

module.exports = GmailCreatorCLI;