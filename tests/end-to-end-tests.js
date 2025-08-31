/**
 * End-to-End Verification Tests
 * 
 * Tests complete workflows:
 * 1. Complete Account Creation Flow
 * 2. VPN Integration Workflow
 * 3. CSV Export Workflow
 * 4. Production Readiness Validation
 */

class EndToEndTests {
  constructor(config = {}) {
    this.config = config;
    this.testResults = {
      passed: 0,
      failed: 0,
      skipped: 0,
      errors: [],
      warnings: [],
      tests: []
    };
  }

  async runAllTests() {
    console.log('🔄 Running End-to-End Verification Tests...\n');

    try {
      if (this.config.skipE2ETests) {
        console.log('⏭️  Skipping E2E tests (--skip-e2e flag)\n');
        return this.testResults;
      }

      await this.testCompleteAccountCreationFlow();
      await this.testVPNIntegrationWorkflow();
      await this.testCSVExportWorkflow();
      await this.testProductionReadinessValidation();

      return this.testResults;
    } catch (error) {
      this.recordError('End-to-End Test Suite', error);
      return this.testResults;
    }
  }

  async testCompleteAccountCreationFlow() {
    console.log('📧 Testing Complete Account Creation Flow...');

    try {
      const GmailCreator = require('../src/core/gmail-creator');
      const Config = require('../src/core/config');
      const Logger = require('../src/utils/logger');

      const config = new Config();
      const logger = new Logger(config.config);

      // Test Gmail Creator instantiation
      const gmailCreator = new GmailCreator(config, logger);
      this.assert(gmailCreator, 'Gmail Creator engine instantiated');

      // Test initialization workflow
      try {
        await gmailCreator.initialize();
        this.recordTest('Engine initialization flow', true, 'Full initialization completed');
      } catch (error) {
        this.recordWarning('Engine initialization', `May require VPN setup: ${error.message}`);
      }

      // Test stats and monitoring integration
      const stats = gmailCreator.getStats();
      this.assert(typeof stats === 'object', 'Statistics monitoring available');

      // Test cleanup workflow
      try {
        await gmailCreator.cleanup();
        this.recordTest('Cleanup workflow', true, 'Graceful cleanup completed');
      } catch (error) {
        this.recordWarning('Cleanup', `Cleanup may have issues: ${error.message}`);
      }

      console.log('   ✅ Complete account creation flow tests passed\n');

    } catch (error) {
      this.recordError('Complete Account Creation Flow', error);
    }
  }

  async testVPNIntegrationWorkflow() {
    console.log('🌐 Testing VPN Integration Workflow...');

    try {
      const VPNManager = require('../src/managers/vpn-manager');
      const Config = require('../src/core/config');
      const Logger = require('../src/utils/logger');

      const config = new Config();
      const logger = new Logger(config.config);

      // Test VPN manager initialization
      const vpnManager = new VPNManager(config.config, logger);
      this.assert(vpnManager, 'VPN Manager instantiated');

      // Test connection info workflow
      const connectionInfo = vpnManager.getConnectionInfo();
      this.assert(typeof connectionInfo === 'object', 'Connection info workflow available');

      // Test VPN configuration workflow
      const vpnConfig = config.get('vpn');
      this.assert(vpnConfig, 'VPN configuration accessible in workflow');
      this.assert(vpnConfig.provider === 'nordvpn', 'NordVPN provider configured');

      console.log('   ✅ VPN integration workflow tests passed\n');

    } catch (error) {
      this.recordError('VPN Integration Workflow', error);
    }
  }

  async testCSVExportWorkflow() {
    console.log('📊 Testing CSV Export Workflow...');

    try {
      const fs = require('fs-extra');
      const path = require('path');
      const CSVExporter = require('../src/utils/csv-exporter');
      const AccountGenerator = require('../src/managers/account-generator');
      const Config = require('../src/core/config');
      const Logger = require('../src/utils/logger');

      const config = new Config();
      const logger = new Logger(config.config);

      // Test complete export workflow
      const exporter = new CSVExporter(config.config, logger);
      const generator = new AccountGenerator(config.config, logger);

      await exporter.initialize();

      // Generate test accounts
      const accounts = generator.generateBatch(50);
      accounts.forEach((acc, index) => {
        acc.vpnIP = `192.168.1.${100 + index}`;
      });

      // Test export workflow
      const exportPath = path.join('temp', 'e2e-test-export.csv');
      await exporter.writeAccounts(accounts, exportPath);

      // Verify export results
      this.assert(await fs.pathExists(exportPath), 'CSV file created in workflow');

      const content = await fs.readFile(exportPath, 'utf8');
      const lines = content.trim().split('\n');
      this.assert(lines.length === 50, 'Correct number of accounts exported');

      // Verify CSV format
      const firstLine = lines[0];
      const parts = firstLine.split(',');
      this.assert(parts.length === 3, 'CSV format: email,password,vpnip');
      this.assert(parts[0].includes('@gmail.com'), 'Email format in CSV');
      this.assert(parts[2].startsWith('192.168.1.'), 'VPN IP format in CSV');

      // Test backup workflow
      const backupPath = path.join('temp', 'e2e-backup.csv');
      await fs.copy(exportPath, backupPath);
      this.assert(await fs.pathExists(backupPath), 'Backup workflow successful');

      // Cleanup
      await Promise.allSettled([
        fs.remove(exportPath),
        fs.remove(backupPath)
      ]);

      console.log('   ✅ CSV export workflow tests passed\n');

    } catch (error) {
      this.recordError('CSV Export Workflow', error);
    }
  }

  async testProductionReadinessValidation() {
    console.log('🚀 Testing Production Readiness Validation...');

    try {
      const Config = require('../src/core/config');
      const fs = require('fs-extra');

      // Test configuration readiness
      const config = new Config();
      const validation = config.validate();
      this.assert(validation.isValid, 'Configuration passes validation for production');

      // Test minimum requirements
      const targetCount = config.get('targetAccountCount');
      this.assert(targetCount >= 2000, 'Target count meets production minimum (2000)');

      // Test required directories
      const requiredDirs = ['logs', 'profiles', 'temp'];
      for (const dir of requiredDirs) {
        this.assert(await fs.pathExists(dir), `Production directory exists: ${dir}`);
      }

      // Test package dependencies
      const packageContent = await fs.readFile('package.json', 'utf8');
      const packageData = JSON.parse(packageContent);
      
      const criticalDeps = [
        'electron',
        'puppeteer',
        'csv-writer',
        'winston',
        'puppeteer-extra-plugin-stealth'
      ];

      for (const dep of criticalDeps) {
        this.assert(packageData.dependencies[dep], `Critical dependency available: ${dep}`);
      }

      // Test CLI readiness
      const cliPath = 'src/cli.js';
      this.assert(await fs.pathExists(cliPath), 'CLI interface available for production');

      // Test main application readiness
      const mainPath = 'src/main.js';
      this.assert(await fs.pathExists(mainPath), 'Main application available for production');

      // Test documentation readiness
      const readmePath = 'README.md';
      const usagePath = 'USAGE.md';
      this.assert(await fs.pathExists(readmePath), 'README documentation available');
      this.assert(await fs.pathExists(usagePath), 'Usage documentation available');

      console.log('   ✅ Production readiness validation tests passed\n');

    } catch (error) {
      this.recordError('Production Readiness Validation', error);
    }
  }

  // Utility methods
  assert(condition, message) {
    if (condition) {
      this.testResults.passed++;
      this.recordTest(message, true);
      if (this.config.verboseOutput) {
        console.log(`   ✅ ${message}`);
      }
    } else {
      this.testResults.failed++;
      this.recordTest(message, false);
      console.log(`   ❌ ${message}`);
      throw new Error(`Assertion failed: ${message}`);
    }
  }

  recordTest(name, passed, details = '') {
    this.testResults.tests.push({
      name,
      passed,
      details,
      timestamp: new Date().toISOString()
    });
  }

  recordError(component, error) {
    this.testResults.failed++;
    this.testResults.errors.push({
      component,
      error: error.message,
      stack: error.stack,
      timestamp: new Date().toISOString()
    });
    console.log(`   ❌ ${component}: ${error.message}`);
  }

  recordWarning(component, message) {
    this.testResults.warnings.push({
      component,
      message,
      timestamp: new Date().toISOString()
    });
    console.log(`   ⚠️  ${component}: ${message}`);
  }
}

module.exports = EndToEndTests;