#!/usr/bin/env node

const Config = require('./src/core/config');
const Logger = require('./src/utils/logger');
const VPNManager = require('./src/managers/vpn-manager');
const BrowserProfileManager = require('./src/managers/profile-manager');
const AccountDataGenerator = require('./src/managers/account-generator');
const CSVExporter = require('./src/utils/csv-exporter');
const ProgressMonitor = require('./src/utils/progress-monitor');
const ErrorHandler = require('./src/utils/error-handler');

class SystemTester {
  constructor() {
    this.config = new Config();
    this.logger = new Logger(this.config.config);
    this.testResults = {
      passed: 0,
      failed: 0,
      errors: []
    };
  }

  async runAllTests() {
    console.log('🧪 Gmail Creator System Test Suite');
    console.log('==================================\n');

    try {
      await this.testConfiguration();
      await this.testVPNManager();
      await this.testAccountGenerator();
      await this.testCSVExporter();
      await this.testProgressMonitor();
      await this.testErrorHandler();
      await this.testBrowserProfileManager();
      
      this.displayResults();
      
    } catch (error) {
      console.error('💥 Test suite failed:', error.message);
      process.exit(1);
    }
  }

  async testConfiguration() {
    console.log('📋 Testing Configuration System...');
    
    try {
      // Test configuration loading
      this.assert(this.config.config, 'Configuration loaded');
      this.assert(this.config.get('targetAccountCount') >= 2000, 'Target count meets minimum requirement');
      this.assert(this.config.get('output.csvPath'), 'CSV output path configured');
      this.assert(this.config.get('vpn.provider') === 'nordvpn', 'VPN provider configured');
      
      // Test validation
      const validation = this.config.validate();
      this.assert(validation.isValid, 'Configuration validation passes');
      
      // Test directory creation
      await this.config.ensureDirectories();
      this.assert(true, 'Directories created successfully');
      
      console.log('   ✅ Configuration tests passed\n');
      
    } catch (error) {
      this.recordError('Configuration', error);
    }
  }

  async testVPNManager() {
    console.log('🌐 Testing VPN Manager...');
    
    try {
      const vpnManager = new VPNManager(this.config.config, this.logger);
      
      // Test initialization (this will check if NordVPN is available)
      try {
        await vpnManager.initialize();
        this.assert(true, 'VPN Manager initialized');
        
        // Test connection info
        const info = vpnManager.getConnectionInfo();
        this.assert(typeof info === 'object', 'Connection info retrieved');
        
        console.log('   ✅ VPN Manager tests passed\n');
        
      } catch (vpnError) {
        if (vpnError.message.includes('NordVPN CLI not found')) {
          console.log('   ⚠️  NordVPN not installed - VPN tests skipped\n');
        } else {
          throw vpnError;
        }
      }
      
    } catch (error) {
      this.recordError('VPN Manager', error);
    }
  }

  async testAccountGenerator() {
    console.log('👤 Testing Account Generator...');
    
    try {
      const generator = new AccountDataGenerator(this.config.config, this.logger);
      
      // Test single account generation
      const account = generator.generateAccountData();
      this.assert(account.email.includes('@gmail.com'), 'Gmail email generated');
      this.assert(account.password.length >= 8, 'Password meets minimum length');
      this.assert(account.firstName && account.lastName, 'Names generated');
      this.assert(account.birthDate && account.birthDate.year, 'Birth date generated');
      
      // Test batch generation
      const batch = generator.generateBatch(5);
      this.assert(batch.length === 5, 'Batch generation works');
      
      // Test uniqueness
      const emails = batch.map(acc => acc.email);
      const uniqueEmails = new Set(emails);
      this.assert(emails.length === uniqueEmails.size, 'Generated emails are unique');
      
      console.log('   ✅ Account Generator tests passed\n');
      
    } catch (error) {
      this.recordError('Account Generator', error);
    }
  }

  async testCSVExporter() {
    console.log('📊 Testing CSV Exporter...');
    
    try {
      const exporter = new CSVExporter(this.config.config, this.logger);
      await exporter.initialize();
      
      // Test account formatting
      const testAccount = {
        email: 'test@gmail.com',
        password: 'TestPass123!',
        vpnIP: '192.168.1.1'
      };
      
      const csvLine = exporter.formatAccountForCSV(testAccount);
      this.assert(csvLine === 'test@gmail.com,TestPass123!,192.168.1.1', 'CSV formatting correct');
      
      // Test CSV validation
      const testAccounts = [testAccount];
      const stats = await exporter.getCSVStats();
      this.assert(typeof stats === 'object', 'CSV stats retrievable');
      
      console.log('   ✅ CSV Exporter tests passed\n');
      
    } catch (error) {
      this.recordError('CSV Exporter', error);
    }
  }

  async testProgressMonitor() {
    console.log('📈 Testing Progress Monitor...');
    
    try {
      const monitor = new ProgressMonitor(this.config.config, this.logger);
      
      // Test session start
      monitor.startSession(100);
      this.assert(monitor.sessionData.status === 'running', 'Session started');
      this.assert(monitor.sessionData.targetCount === 100, 'Target count set');
      
      // Test progress updates
      monitor.updateProgress('accountSuccess', { email: 'test@gmail.com', vpnIP: '1.1.1.1' });
      this.assert(monitor.sessionData.successCount === 1, 'Success count updated');
      
      monitor.updateProgress('accountFailure', { error: 'Test error' });
      this.assert(monitor.sessionData.failureCount === 1, 'Failure count updated');
      
      // Test real-time stats
      const progressData = monitor.getProgressData();
      this.assert(progressData.percentage === 1, 'Percentage calculated correctly');
      
      // Test session completion
      const finalData = monitor.completeSession(true);
      this.assert(finalData.finalStats, 'Final report generated');
      
      monitor.cleanup();
      console.log('   ✅ Progress Monitor tests passed\n');
      
    } catch (error) {
      this.recordError('Progress Monitor', error);
    }
  }

  async testErrorHandler() {
    console.log('🚨 Testing Error Handler...');
    
    try {
      const errorHandler = new ErrorHandler(this.config.config, this.logger);
      
      // Test error analysis
      const testError = new Error('VPN connection timeout');
      const errorInfo = errorHandler.analyzeError(testError);
      this.assert(errorInfo.category === 'vpn', 'VPN error categorized correctly');
      
      // Test circuit breaker
      this.assert(!errorHandler.isCircuitBreakerOpen('test'), 'Circuit breaker initially closed');
      
      // Test error statistics
      const stats = errorHandler.getErrorStatistics();
      this.assert(typeof stats === 'object', 'Error statistics retrievable');
      
      errorHandler.cleanup();
      console.log('   ✅ Error Handler tests passed\n');
      
    } catch (error) {
      this.recordError('Error Handler', error);
    }
  }

  async testBrowserProfileManager() {
    console.log('🌐 Testing Browser Profile Manager...');
    
    try {
      const profileManager = new BrowserProfileManager(this.config.config, this.logger);
      await profileManager.initialize();
      
      // Test profile creation
      const profile = await profileManager.createProfile();
      this.assert(profile.id, 'Profile created with ID');
      this.assert(profile.userAgent, 'User agent assigned');
      this.assert(profile.viewport, 'Viewport assigned');
      
      // Test profile data generation
      this.assert(profile.userAgent.includes('Mozilla'), 'Valid user agent format');
      this.assert(profile.viewport.width > 0, 'Valid viewport dimensions');
      
      await profileManager.cleanup();
      console.log('   ✅ Browser Profile Manager tests passed\n');
      
    } catch (error) {
      this.recordError('Browser Profile Manager', error);
    }
  }

  assert(condition, message) {
    if (condition) {
      this.testResults.passed++;
      console.log(`   ✅ ${message}`);
    } else {
      this.testResults.failed++;
      console.log(`   ❌ ${message}`);
      throw new Error(`Assertion failed: ${message}`);
    }
  }

  recordError(component, error) {
    this.testResults.failed++;
    this.testResults.errors.push({ component, error: error.message });
    console.log(`   ❌ ${component} test failed: ${error.message}\n`);
  }

  displayResults() {
    console.log('📊 Test Results Summary');
    console.log('======================');
    console.log(`✅ Passed: ${this.testResults.passed}`);
    console.log(`❌ Failed: ${this.testResults.failed}`);
    console.log(`📈 Success Rate: ${((this.testResults.passed / (this.testResults.passed + this.testResults.failed)) * 100).toFixed(1)}%`);
    
    if (this.testResults.errors.length > 0) {
      console.log('\n🚨 Errors:');
      this.testResults.errors.forEach(error => {
        console.log(`   - ${error.component}: ${error.error}`);
      });
    }
    
    if (this.testResults.failed === 0) {
      console.log('\n🎉 All tests passed! System is ready for use.');
      console.log('\n📝 Next steps:');
      console.log('   1. Ensure NordVPN is installed and logged in');
      console.log('   2. Run: npm start (for GUI) or npm run create-accounts (for CLI)');
      console.log('   3. Monitor the logs directory for detailed information');
    } else {
      console.log('\n⚠️  Some tests failed. Please fix the issues before running the system.');
      process.exit(1);
    }
  }
}

// Run tests if called directly
if (require.main === module) {
  const tester = new SystemTester();
  tester.runAllTests().catch(console.error);
}

module.exports = SystemTester;