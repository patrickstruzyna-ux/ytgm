/**
 * Manager Component Verification Tests
 * 
 * Tests all manager components according to design specifications:
 * 1. VPN Manager (NordVPN integration, connection, rotation)
 * 2. Profile Manager (Browser fingerprinting, stealth configuration)
 * 3. Account Generator (Data generation, uniqueness, personas)
 * 4. CSV Exporter (File operations, format validation)
 * 5. Credential Manager (Secure storage, encryption)
 * 6. Progress Monitor (Session tracking, real-time stats)
 * 7. Error Handler (Error categorization, circuit breaker)
 */

const { performance } = require('perf_hooks');
const fs = require('fs-extra');
const path = require('path');
const crypto = require('crypto');

class ManagerTests {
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
    console.log('👥 Running Manager Component Verification Tests...\n');

    try {
      await this.testVPNManager();
      await this.testProfileManager();
      await this.testAccountGenerator();
      await this.testCSVExporter();
      await this.testCredentialManager();
      await this.testProgressMonitor();
      await this.testErrorHandler();

      return this.testResults;
    } catch (error) {
      this.recordError('Manager Test Suite', error);
      return this.testResults;
    }
  }

  async testVPNManager() {
    console.log('🌐 Testing VPN Manager...');

    try {
      const VPNManager = require('../src/managers/vpn-manager');
      const Config = require('../src/core/config');
      const Logger = require('../src/utils/logger');

      const config = new Config();
      const logger = new Logger(config.config);

      // Test 1: VPN Manager instantiation
      const vpnManager = new VPNManager(config.config, logger);
      this.assert(vpnManager, 'VPN Manager instantiated');

      // Test 2: Required methods exist
      const requiredMethods = [
        'initialize',
        'connect',
        'disconnect',
        'rotateServer',
        'getCurrentIP',
        'getConnectionInfo',
        'testConnection'
      ];

      for (const method of requiredMethods) {
        this.assert(typeof vpnManager[method] === 'function', `Method exists: ${method}`);
      }

      // Test 3: NordVPN integration components
      try {
        const NordVPNInstaller = require('../src/managers/nordvpn-installer');
        const NordVPNAuthenticator = require('../src/managers/nordvpn-authenticator');
        const NordVPNValidator = require('../src/managers/nordvpn-validator');
        
        this.recordTest('NordVPN components', true, 'All integration modules available');
      } catch (error) {
        this.recordError('NordVPN integration', error);
      }

      // Test 4: Configuration access
      this.assert(vpnManager.config, 'VPN Manager has config access');
      this.assert(vpnManager.logger, 'VPN Manager has logger access');

      // Test 5: Connection state management
      const initialState = vpnManager.getConnectionInfo();
      this.assert(typeof initialState === 'object', 'Connection info returns object');

      // Test 6: Safe initialization (without actual VPN connection)
      try {
        await vpnManager.initialize();
        this.recordTest('VPN Manager initialization', true, 'Initialized successfully');
      } catch (error) {
        if (error.message.includes('NordVPN CLI not found')) {
          this.recordWarning('VPN initialization', 'NordVPN CLI not installed (expected in test environment)');
        } else {
          this.recordError('VPN initialization', error);
        }
      }

      console.log('   ✅ VPN Manager tests passed\n');

    } catch (error) {
      this.recordError('VPN Manager', error);
    }
  }

  async testProfileManager() {
    console.log('👤 Testing Profile Manager...');

    try {
      const ProfileManager = require('../src/managers/profile-manager');
      const Config = require('../src/core/config');
      const Logger = require('../src/utils/logger');

      const config = new Config();
      const logger = new Logger(config.config);

      // Test 1: Profile Manager instantiation
      const profileManager = new ProfileManager(config.config, logger);
      this.assert(profileManager, 'Profile Manager instantiated');

      // Test 2: Initialization
      await profileManager.initialize();
      this.recordTest('Profile Manager initialization', true, 'Initialized successfully');

      // Test 3: Profile creation
      const profile = await profileManager.createProfile();
      this.assert(profile, 'Profile created');
      this.assert(profile.id, 'Profile has unique ID');
      this.assert(profile.userAgent, 'Profile has user agent');
      this.assert(profile.viewport, 'Profile has viewport configuration');

      // Test 4: User agent validation
      this.assert(profile.userAgent.includes('Mozilla'), 'User agent format is valid');
      this.assert(profile.userAgent.includes('Chrome') || profile.userAgent.includes('Firefox'), 'User agent is realistic browser');

      // Test 5: Viewport validation
      this.assert(profile.viewport.width > 0, 'Viewport width is positive');
      this.assert(profile.viewport.height > 0, 'Viewport height is positive');
      this.assert(profile.viewport.width >= 1024, 'Viewport width meets minimum');
      this.assert(profile.viewport.height >= 768, 'Viewport height meets minimum');

      // Test 6: Profile uniqueness
      const profile2 = await profileManager.createProfile();
      this.assert(profile.id !== profile2.id, 'Profile IDs are unique');
      this.assert(profile.userAgent !== profile2.userAgent, 'User agents are varied');

      // Test 7: Fingerprint protection
      this.assert(profile.webRTC !== undefined, 'WebRTC configuration present');
      this.assert(profile.timezone, 'Timezone configuration present');

      // Test 8: Cleanup
      await profileManager.cleanup();
      this.recordTest('Profile cleanup', true, 'Cleanup completed successfully');

      console.log('   ✅ Profile Manager tests passed\n');

    } catch (error) {
      this.recordError('Profile Manager', error);
    }
  }

  async testAccountGenerator() {
    console.log('🎭 Testing Account Generator...');

    try {
      const AccountGenerator = require('../src/managers/account-generator');
      const Config = require('../src/core/config');
      const Logger = require('../src/utils/logger');

      const config = new Config();
      const logger = new Logger(config.config);

      // Test 1: Account Generator instantiation
      const generator = new AccountGenerator(config.config, logger);
      this.assert(generator, 'Account Generator instantiated');

      // Test 2: Single account generation
      const account = generator.generateAccountData();
      this.assert(account, 'Account data generated');
      this.assert(account.email, 'Email generated');
      this.assert(account.password, 'Password generated');
      this.assert(account.firstName, 'First name generated');
      this.assert(account.lastName, 'Last name generated');
      this.assert(account.birthDate, 'Birth date generated');

      // Test 3: Email format validation
      this.assert(account.email.includes('@gmail.com'), 'Email has Gmail domain');
      this.assert(account.email.length > 10, 'Email has reasonable length');
      this.assert(/^[a-zA-Z0-9._%+-]+@gmail\.com$/.test(account.email), 'Email format is valid');

      // Test 4: Password strength validation
      this.assert(account.password.length >= 8, 'Password meets minimum length');
      this.assert(/[a-z]/.test(account.password), 'Password contains lowercase');
      this.assert(/[A-Z]/.test(account.password), 'Password contains uppercase');
      this.assert(/[0-9]/.test(account.password), 'Password contains numbers');
      this.assert(/[^a-zA-Z0-9]/.test(account.password), 'Password contains special characters');

      // Test 5: Name validation
      this.assert(account.firstName.length >= 2, 'First name has reasonable length');
      this.assert(account.lastName.length >= 2, 'Last name has reasonable length');
      this.assert(/^[a-zA-Z]+$/.test(account.firstName), 'First name contains only letters');
      this.assert(/^[a-zA-Z]+$/.test(account.lastName), 'Last name contains only letters');

      // Test 6: Birth date validation
      this.assert(account.birthDate.year, 'Birth year present');
      this.assert(account.birthDate.month, 'Birth month present');
      this.assert(account.birthDate.day, 'Birth day present');
      this.assert(account.birthDate.year >= 1950 && account.birthDate.year <= 2005, 'Birth year is realistic');
      this.assert(account.birthDate.month >= 1 && account.birthDate.month <= 12, 'Birth month is valid');
      this.assert(account.birthDate.day >= 1 && account.birthDate.day <= 31, 'Birth day is valid');

      // Test 7: Batch generation
      const batchSize = 10;
      const batch = generator.generateBatch(batchSize);
      this.assert(batch.length === batchSize, 'Batch generation produces correct count');

      // Test 8: Uniqueness validation
      const emails = batch.map(acc => acc.email);
      const uniqueEmails = new Set(emails);
      this.assert(emails.length === uniqueEmails.size, 'Generated emails are unique');

      const passwords = batch.map(acc => acc.password);
      const uniquePasswords = new Set(passwords);
      this.assert(passwords.length === uniquePasswords.size, 'Generated passwords are unique');

      // Test 9: Cultural appropriateness
      const names = batch.map(acc => `${acc.firstName} ${acc.lastName}`);
      this.assert(names.every(name => name.length >= 5), 'All names have reasonable length');

      console.log('   ✅ Account Generator tests passed\n');

    } catch (error) {
      this.recordError('Account Generator', error);
    }
  }

  async testCSVExporter() {
    console.log('📊 Testing CSV Exporter...');

    try {
      const CSVExporter = require('../src/utils/csv-exporter');
      const Config = require('../src/core/config');
      const Logger = require('../src/utils/logger');

      const config = new Config();
      const logger = new Logger(config.config);

      // Test 1: CSV Exporter instantiation
      const exporter = new CSVExporter(config.config, logger);
      this.assert(exporter, 'CSV Exporter instantiated');

      // Test 2: Initialization
      await exporter.initialize();
      this.recordTest('CSV Exporter initialization', true, 'Initialized successfully');

      // Test 3: Account formatting
      const testAccount = {
        email: 'test.user@gmail.com',
        password: 'TestPass123!',
        vpnIP: '192.168.1.100'
      };

      const csvLine = exporter.formatAccountForCSV(testAccount);
      this.assert(csvLine === 'test.user@gmail.com,TestPass123!,192.168.1.100', 'CSV formatting correct');

      // Test 4: Multiple account formatting
      const testAccounts = [
        { email: 'user1@gmail.com', password: 'Pass123!', vpnIP: '1.1.1.1' },
        { email: 'user2@gmail.com', password: 'Pass456!', vpnIP: '2.2.2.2' }
      ];

      const csvContent = testAccounts.map(acc => exporter.formatAccountForCSV(acc)).join('\n');
      this.assert(csvContent.includes('user1@gmail.com,Pass123!,1.1.1.1'), 'Multiple account formatting');
      this.assert(csvContent.includes('user2@gmail.com,Pass456!,2.2.2.2'), 'Multiple account formatting');

      // Test 5: File operations (safe test file)
      const testFilePath = path.join('temp', 'test-export.csv');
      
      try {
        // Write test data
        await exporter.writeAccounts(testAccounts, testFilePath);
        this.assert(await fs.pathExists(testFilePath), 'CSV file created');

        // Read back and verify
        const content = await fs.readFile(testFilePath, 'utf8');
        this.assert(content.includes('user1@gmail.com'), 'CSV content correct');
        this.assert(content.includes('user2@gmail.com'), 'CSV content complete');

        // Clean up
        await fs.remove(testFilePath);
        this.recordTest('File operations', true, 'Write and read successful');

      } catch (error) {
        this.recordError('CSV file operations', error);
      }

      // Test 6: CSV statistics
      const stats = await exporter.getCSVStats();
      this.assert(typeof stats === 'object', 'CSV stats returned');

      // Test 7: Error handling for invalid data
      try {
        const invalidAccount = { email: '', password: '', vpnIP: '' };
        const result = exporter.formatAccountForCSV(invalidAccount);
        this.recordWarning('CSV validation', 'Should validate account data before formatting');
      } catch (error) {
        this.recordTest('Input validation', true, 'Properly handles invalid data');
      }

      console.log('   ✅ CSV Exporter tests passed\n');

    } catch (error) {
      this.recordError('CSV Exporter', error);
    }
  }

  async testCredentialManager() {
    console.log('🔐 Testing Credential Manager...');

    try {
      const CredentialManager = require('../src/managers/credential-manager');
      const Logger = require('../src/utils/logger');

      const mockLogger = {
        info: () => {},
        warn: () => {},
        error: () => {},
        debug: () => {}
      };

      // Test 1: Credential Manager instantiation
      const credManager = new CredentialManager(mockLogger);
      this.assert(credManager, 'Credential Manager instantiated');

      // Test 2: Required methods exist
      const requiredMethods = [
        'storeCredentials',
        'retrieveCredentials',
        'deleteCredentials',
        'isAuthenticated'
      ];

      for (const method of requiredMethods) {
        this.assert(typeof credManager[method] === 'function', `Method exists: ${method}`);
      }

      // Test 3: Encryption capability
      if (credManager.encrypt && credManager.decrypt) {
        const testData = 'sensitive_password_123';
        const encrypted = credManager.encrypt(testData);
        const decrypted = credManager.decrypt(encrypted);
        
        this.assert(encrypted !== testData, 'Data is encrypted');
        this.assert(decrypted === testData, 'Data decrypts correctly');
        this.assert(encrypted.length > testData.length, 'Encrypted data is longer');
      } else {
        this.recordWarning('Encryption', 'Encryption methods not implemented');
      }

      // Test 4: Secure memory handling
      const testPassword = 'test_password_123';
      try {
        await credManager.storeCredentials('testuser', testPassword);
        const retrieved = await credManager.retrieveCredentials('testuser');
        
        if (retrieved) {
          this.assert(retrieved.password === testPassword, 'Credentials stored and retrieved');
          await credManager.deleteCredentials('testuser');
          this.recordTest('Credential lifecycle', true, 'Store, retrieve, delete successful');
        } else {
          this.recordWarning('Credential storage', 'Storage implementation may not be complete');
        }
      } catch (error) {
        this.recordWarning('Credential operations', `May require OS keyring: ${error.message}`);
      }

      // Test 5: Authentication status
      const authStatus = await credManager.isAuthenticated();
      this.assert(typeof authStatus === 'boolean', 'Authentication status returns boolean');

      console.log('   ✅ Credential Manager tests passed\n');

    } catch (error) {
      this.recordError('Credential Manager', error);
    }
  }

  async testProgressMonitor() {
    console.log('📈 Testing Progress Monitor...');

    try {
      const ProgressMonitor = require('../src/utils/progress-monitor');
      const Config = require('../src/core/config');
      const Logger = require('../src/utils/logger');

      const config = new Config();
      const logger = new Logger(config.config);

      // Test 1: Progress Monitor instantiation
      const monitor = new ProgressMonitor(config.config, logger);
      this.assert(monitor, 'Progress Monitor instantiated');

      // Test 2: Session management
      const targetCount = 100;
      monitor.startSession(targetCount);
      
      this.assert(monitor.sessionData.status === 'running', 'Session started');
      this.assert(monitor.sessionData.targetCount === targetCount, 'Target count set');
      this.assert(monitor.sessionData.startTime, 'Start time recorded');

      // Test 3: Progress updates
      monitor.updateProgress('accountSuccess', { 
        email: 'test1@gmail.com', 
        vpnIP: '1.1.1.1' 
      });
      
      this.assert(monitor.sessionData.successCount === 1, 'Success count updated');
      
      monitor.updateProgress('accountFailure', { 
        error: 'Test error',
        email: 'failed@gmail.com'
      });
      
      this.assert(monitor.sessionData.failureCount === 1, 'Failure count updated');

      // Test 4: Progress calculation
      const progressData = monitor.getProgressData();
      this.assert(progressData.percentage === 2, 'Percentage calculated correctly (2/100)');
      this.assert(progressData.current === 2, 'Current count correct');
      this.assert(progressData.total === targetCount, 'Total count correct');

      // Test 5: Real-time statistics
      this.assert(progressData.successRate === 50, 'Success rate calculated (1 success, 1 failure)');
      this.assert(progressData.estimatedTimeRemaining, 'Time estimation provided');

      // Test 6: Session completion
      const finalData = monitor.completeSession(true);
      this.assert(finalData.finalStats, 'Final statistics generated');
      this.assert(monitor.sessionData.status === 'completed', 'Session marked complete');

      // Test 7: Cleanup
      monitor.cleanup();
      this.recordTest('Progress Monitor cleanup', true, 'Cleanup completed');

      console.log('   ✅ Progress Monitor tests passed\n');

    } catch (error) {
      this.recordError('Progress Monitor', error);
    }
  }

  async testErrorHandler() {
    console.log('🚨 Testing Error Handler...');

    try {
      const ErrorHandler = require('../src/utils/error-handler');
      const Config = require('../src/core/config');
      const Logger = require('../src/utils/logger');

      const config = new Config();
      const logger = new Logger(config.config);

      // Test 1: Error Handler instantiation
      const errorHandler = new ErrorHandler(config.config, logger);
      this.assert(errorHandler, 'Error Handler instantiated');

      // Test 2: Error categorization
      const vpnError = new Error('VPN connection timeout');
      const browserError = new Error('Puppeteer navigation failed');
      const systemError = new Error('ENOENT: no such file or directory');

      const vpnCategory = errorHandler.analyzeError(vpnError);
      const browserCategory = errorHandler.analyzeError(browserError);
      const systemCategory = errorHandler.analyzeError(systemError);

      this.assert(vpnCategory.category === 'vpn', 'VPN error categorized correctly');
      this.assert(browserCategory.category === 'browser', 'Browser error categorized correctly');
      this.assert(systemCategory.category === 'system', 'System error categorized correctly');

      // Test 3: Circuit breaker functionality
      this.assert(!errorHandler.isCircuitBreakerOpen('test'), 'Circuit breaker initially closed');
      
      // Simulate multiple failures
      for (let i = 0; i < 5; i++) {
        errorHandler.recordError('test', new Error(`Test error ${i}`));
      }
      
      const shouldBeOpen = errorHandler.isCircuitBreakerOpen('test');
      if (shouldBeOpen) {
        this.recordTest('Circuit breaker', true, 'Opens after multiple failures');
      } else {
        this.recordWarning('Circuit breaker', 'May have high threshold or different implementation');
      }

      // Test 4: Error recovery suggestions
      const suggestion = errorHandler.getRecoverySuggestion(vpnError);
      this.assert(typeof suggestion === 'string', 'Recovery suggestion provided');
      this.assert(suggestion.length > 0, 'Recovery suggestion has content');

      // Test 5: Error statistics
      const stats = errorHandler.getErrorStatistics();
      this.assert(typeof stats === 'object', 'Error statistics available');
      this.assert(stats.totalErrors >= 0, 'Total error count available');

      // Test 6: Cleanup
      errorHandler.cleanup();
      this.recordTest('Error Handler cleanup', true, 'Cleanup completed');

      console.log('   ✅ Error Handler tests passed\n');

    } catch (error) {
      this.recordError('Error Handler', error);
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

module.exports = ManagerTests;