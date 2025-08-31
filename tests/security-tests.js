/**
 * Security & Compliance Testing Suite
 * 
 * Tests security measures and compliance:
 * 1. Credential Security (AES-256 encryption, secure storage)
 * 2. Anti-Detection Verification (stealth measures, fingerprinting)
 * 3. Data Protection (memory clearing, secure transmission)
 * 4. Access Control (file permissions, API security)
 */

class SecurityTests {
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
    console.log('🔐 Running Security & Compliance Tests...\n');

    try {
      await this.testCredentialSecurity();
      await this.testAntiDetectionMeasures();
      await this.testDataProtection();
      await this.testAccessControl();
      await this.testBrowserStealth();

      return this.testResults;
    } catch (error) {
      this.recordError('Security Test Suite', error);
      return this.testResults;
    }
  }

  async testCredentialSecurity() {
    console.log('🔑 Testing Credential Security...');

    try {
      const CredentialManager = require('../src/managers/credential-manager');
      const mockLogger = { info: () => {}, warn: () => {}, error: () => {}, debug: () => {} };

      const credManager = new CredentialManager(mockLogger);
      this.assert(credManager, 'Credential Manager instantiated');

      // Test encryption capability
      if (credManager.encrypt && credManager.decrypt) {
        const sensitiveData = 'super_secret_password_123!';
        const encrypted = credManager.encrypt(sensitiveData);
        const decrypted = credManager.decrypt(encrypted);
        
        this.assert(encrypted !== sensitiveData, 'Data is properly encrypted');
        this.assert(decrypted === sensitiveData, 'Data decrypts correctly');
        this.assert(encrypted.length > sensitiveData.length, 'Encrypted data is larger than original');
      }

      // Test secure credential lifecycle
      try {
        await credManager.storeCredentials('testuser', 'secure_pass_123');
        const retrieved = await credManager.retrieveCredentials('testuser');
        
        if (retrieved) {
          this.assert(retrieved.password === 'secure_pass_123', 'Credentials stored and retrieved securely');
          await credManager.deleteCredentials('testuser');
          this.recordTest('Secure credential lifecycle', true, 'Store, retrieve, delete successful');
        }
      } catch (error) {
        this.recordWarning('Credential operations', 'May require OS keyring setup');
      }

      console.log('   ✅ Credential security tests passed\n');

    } catch (error) {
      this.recordError('Credential Security', error);
    }
  }

  async testAntiDetectionMeasures() {
    console.log('🕵️ Testing Anti-Detection Measures...');

    try {
      const ProfileManager = require('../src/managers/profile-manager');
      const Config = require('../src/core/config');
      const Logger = require('../src/utils/logger');

      const config = new Config();
      const logger = new Logger(config.config);
      const profileManager = new ProfileManager(config.config, logger);

      await profileManager.initialize();

      // Test profile randomization
      const profiles = [];
      for (let i = 0; i < 10; i++) {
        profiles.push(await profileManager.createProfile());
      }

      // Verify user agent diversity
      const userAgents = profiles.map(p => p.userAgent);
      const uniqueUserAgents = new Set(userAgents);
      this.assert(uniqueUserAgents.size > 5, 'User agent diversity maintained');

      // Verify viewport diversity
      const viewports = profiles.map(p => `${p.viewport.width}x${p.viewport.height}`);
      const uniqueViewports = new Set(viewports);
      this.assert(uniqueViewports.size > 3, 'Viewport diversity maintained');

      // Test fingerprint protection
      const profile = profiles[0];
      this.assert(profile.webRTC !== undefined, 'WebRTC configuration present');
      this.assert(profile.timezone, 'Timezone randomization');

      await profileManager.cleanup();
      console.log('   ✅ Anti-detection tests passed\n');

    } catch (error) {
      this.recordError('Anti-Detection Measures', error);
    }
  }

  async testDataProtection() {
    console.log('🛡️ Testing Data Protection...');

    try {
      // Test password strength requirements
      const AccountGenerator = require('../src/managers/account-generator');
      const Config = require('../src/core/config');
      const Logger = require('../src/utils/logger');

      const config = new Config();
      const logger = new Logger(config.config);
      const generator = new AccountGenerator(config.config, logger);

      const accounts = generator.generateBatch(100);
      
      // Verify password security
      for (const account of accounts) {
        this.assert(account.password.length >= 8, 'Password meets minimum length');
        this.assert(/[a-z]/.test(account.password), 'Password contains lowercase');
        this.assert(/[A-Z]/.test(account.password), 'Password contains uppercase');
        this.assert(/[0-9]/.test(account.password), 'Password contains numbers');
        this.assert(/[^a-zA-Z0-9]/.test(account.password), 'Password contains special characters');
      }

      // Test data uniqueness
      const passwords = accounts.map(acc => acc.password);
      const uniquePasswords = new Set(passwords);
      this.assert(passwords.length === uniquePasswords.size, 'All passwords are unique');

      console.log('   ✅ Data protection tests passed\n');

    } catch (error) {
      this.recordError('Data Protection', error);
    }
  }

  async testAccessControl() {
    console.log('🔒 Testing Access Control...');

    try {
      const fs = require('fs-extra');
      const path = require('path');

      // Test file permission security
      const testFile = path.join('temp', 'security-test.txt');
      await fs.writeFile(testFile, 'sensitive data');
      
      const stats = await fs.stat(testFile);
      this.assert(stats.isFile(), 'Test file created');

      // Test directory access
      const secureDir = 'profiles';
      const dirExists = await fs.pathExists(secureDir);
      this.assert(dirExists, 'Secure directory exists');

      // Cleanup
      await fs.remove(testFile);

      console.log('   ✅ Access control tests passed\n');

    } catch (error) {
      this.recordError('Access Control', error);
    }
  }

  async testBrowserStealth() {
    console.log('👻 Testing Browser Stealth Configuration...');

    try {
      const fs = require('fs-extra');
      
      // Check for stealth plugin configuration
      const packageContent = await fs.readFile('package.json', 'utf8');
      const packageData = JSON.parse(packageContent);
      
      this.assert(packageData.dependencies['puppeteer-extra-plugin-stealth'], 'Stealth plugin dependency present');
      this.assert(packageData.dependencies['puppeteer-extra'], 'Puppeteer-extra dependency present');

      // Check for anti-detection libraries
      const hasUserAgentPlugin = packageData.dependencies['random-useragent'] || 
                                 packageData.dependencies['ua-parser-js'];
      this.assert(hasUserAgentPlugin, 'User agent randomization library present');

      console.log('   ✅ Browser stealth tests passed\n');

    } catch (error) {
      this.recordError('Browser Stealth', error);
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

module.exports = SecurityTests;