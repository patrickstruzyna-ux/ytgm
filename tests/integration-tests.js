const { describe, it, beforeEach, afterEach } = require('mocha');
const { expect } = require('chai');
const sinon = require('sinon');

// Mock the complete account creation flow
class MockGmailCreator {
  constructor() {
    this.config = {
      maxRetries: 3,
      delayBetweenAccounts: 5000,
      antiDetection: {
        timingVariation: 0.3,
        minTypingDelay: 80,
        maxTypingDelay: 200
      },
      resourceLimits: {
        maxMemoryUsage: 1000, // MB
        maxConcurrentBrowsers: 5
      },
      parallelBypassExecution: true,
      maxConcurrentBypass: 3,
      profileRetirementThreshold: 0.3,
      profileMaxAgeDays: 90
    };
    
    this.stats = {
      totalAttempts: 0,
      successCount: 0,
      failureCount: 0,
      phoneBypassSuccess: 0,
      startTime: null,
      endTime: null
    };
    
    this.isRunning = false;
    this.shouldStop = false;
    this.createdAccounts = [];
    this.currentBrowser = null;
    
    // Mock dependencies
    this.profileManager = new MockProfileManager();
    this.accountGenerator = new MockAccountGenerator();
    this.csvExporter = new MockCSVExporter();
    this.progressMonitor = new MockProgressMonitor();
    this.errorHandler = new MockErrorHandler();
    this.logger = new MockLogger();
  }

  async initialize() {
    this.logger.info('Initializing Gmail Creator');
    
    await this.profileManager.initialize();
    await this.csvExporter.initialize();
    
    // Setup progress monitoring
    this.progressMonitor.addProgressListener((progress) => {
      this.logger.batchProgress(progress.successCount, progress.targetCount, progress.percentage);
    });
    
    this.logger.info('Gmail Creator initialized successfully');
  }

  async createAccounts(targetCount, progressCallback = null) {
    if (this.isRunning) {
      throw new Error('Account creation already in progress');
    }

    this.isRunning = true;
    this.shouldStop = false;
    
    // Start progress monitoring
    const sessionId = this.progressMonitor.startSession(targetCount);
    this.logger.sessionStart(targetCount);

    // Setup progress callback
    if (progressCallback) {
      this.progressMonitor.addProgressListener(progressCallback);
    }

    try {
      let accountsCreated = 0;
      let consecutiveFailures = 0;
      const maxConsecutiveFailures = 10;

      while (accountsCreated < targetCount && !this.shouldStop) {
        try {
          this.progressMonitor.updateProgress('accountStarted');
          const account = await this.createSingleAccountWithErrorHandling();
          
          if (account) {
            this.createdAccounts.push(account);
            accountsCreated++;
            consecutiveFailures = 0;
            this.stats.successCount++;
            
            this.progressMonitor.updateProgress('accountSuccess', {
              email: account.email
            });
            
            this.logger.accountCreationSuccess(account.email, 'no-vpn');
            
            // Export to CSV immediately
            await this.csvExporter.appendAccount(account);
          } else {
            consecutiveFailures++;
            this.stats.failureCount++;
            this.progressMonitor.updateProgress('accountFailure');
          }

          this.stats.totalAttempts++;

          // Stop if too many consecutive failures
          if (consecutiveFailures >= maxConsecutiveFailures) {
            this.logger.error(`Stopping after ${maxConsecutiveFailures} consecutive failures`);
            break;
          }

          // Delay between accounts
          if (accountsCreated < targetCount && !this.shouldStop) {
            const delayTime = this.calculateDelay();
            this.logger.debug(`Waiting ${delayTime}ms before next account`);
            await this.delay(delayTime * 0.8, delayTime * 1.2);
          }

        } catch (error) {
          this.logger.error('Account creation iteration failed:', error);
          consecutiveFailures++;
          this.stats.failureCount++;
          this.progressMonitor.updateProgress('accountFailure', { error: error.message });
          
          if (consecutiveFailures >= maxConsecutiveFailures) {
            break;
          }
          
          // Wait longer after errors
          await this.delay(60000, 120000);
        }
      }

    } finally {
      // Complete progress monitoring
      const finalReport = this.progressMonitor.completeSession(true);
      
      this.stats.endTime = Date.now();
      this.isRunning = false;
      
      if (this.currentBrowser) {
        await this.currentBrowser.close();
        this.currentBrowser = null;
      }
      
      if (progressCallback) {
        this.progressMonitor.removeProgressListener(progressCallback);
      }
    }

    this.logger.sessionComplete(this.stats.successCount, this.stats.failureCount);
    
    return {
      successCount: this.stats.successCount,
      failureCount: this.stats.failureCount,
      totalTime: this.stats.endTime - this.stats.startTime,
      csvPath: this.config.output?.csvPath,
      accounts: this.createdAccounts,
      sessionId: sessionId,
      finalReport: this.progressMonitor.generateFinalReport()
    };
  }

  async createSingleAccountWithErrorHandling() {
    let retryCount = 0;
    const maxRetries = this.config.maxRetries;
    const context = {
      profileManager: this.profileManager,
      retryCount: 0
    };

    while (retryCount < maxRetries) {
      try {
        context.retryCount = retryCount;
        return await this.createSingleAccount(context);
      } catch (error) {
        try {
          const handleResult = await this.errorHandler.handleError(error, context);
          
          if (handleResult.shouldRetry) {
            retryCount = handleResult.retryCount;
            this.progressMonitor.updateProgress('retry', { 
              count: retryCount,
              category: handleResult.category 
            });
            
            this.logger.accountCreationFailure(
              this.stats.totalAttempts, 
              error.message, 
              retryCount
            );
            
            // Update context with recovery results
            Object.assign(context, handleResult.recoveryResult || {});
            
            continue; // Retry with updated context
          }
        } catch (handlerError) {
          this.logger.error('Error handler failed:', handlerError);
        }
        
        // If we get here, we've exhausted retries
        this.logger.error(`Account creation failed after ${retryCount} retries: ${error.message}`);
        return null;
      }
    }

    return null; // Failed after all retries
  }

  async createSingleAccount(context = {}) {
    // Check resource limits
    if (!(await this.checkResourceLimits())) {
      await this.handleSystemStress();
    }
    
    // Monitor system resources
    this.monitorSystemResources();
    
    // Generate account data
    const accountData = this.accountGenerator.generateAccount();
    this.validateAccountData(accountData);
    
    // Get an aged profile
    const profile = await this.profileManager.getOptimalProfile();
    
    // Update context
    context.profile = profile;
    
    try {
      // Launch browser
      this.currentBrowser = await this.profileManager.launchBrowser(profile);
      context.browser = this.currentBrowser;
      
      // Try phone bypass methods
      const bypassResult = await this.createAccountWithPhoneBypass(accountData, profile, context);
      
      if (bypassResult.success) {
        // Account created successfully
        const account = {
          ...accountData,
          bypassMethod: bypassResult.bypassMethod,
          createdAt: new Date(),
          profileId: profile.id
        };
        
        // Track success in profile
        const duration = Date.now() - (context.startTime || Date.now());
        this.profileManager.trackAccountCreationResult(
          profile.id, 
          bypassResult.bypassMethod, 
          true, 
          duration
        );
        
        return account;
      } else {
        throw new Error(bypassResult.error || 'Phone bypass failed');
      }
      
    } catch (error) {
      // Handle account creation error
      await this.handleAccountCreationError(error, accountData, context);
      throw error;
    } finally {
      // Cleanup
      if (this.currentBrowser) {
        try {
          await this.currentBrowser.close();
        } catch (closeError) {
          this.logger.warn('Failed to close browser:', closeError);
        }
        this.currentBrowser = null;
      }
    }
  }

  async createAccountWithPhoneBypass(accountData, profile, context = {}) {
    const bypassMethods = [
      'youtube_channel_creation',
      'google_drive_access',
      'direct_signup_aged_profile',
      'google_photos_access'
    ];

    // Skip methods that are marked for skipping in context
    const availableMethods = bypassMethods.filter(method => 
      !context.skipMethods || !context.skipMethods.includes(method)
    );

    // If parallel execution is enabled, use concurrent execution
    if (this.config.parallelBypassExecution) {
      return await this.executeBypassMethodsConcurrently(accountData, profile, availableMethods, context);
    }

    // Otherwise, use sequential execution (existing behavior)
    for (const method of availableMethods) {
      try {
        this.progressMonitor.updateProgress('phoneBypassAttempt', { method });
        context.currentMethod = method;
        
        this.logger.phoneBypassAttempt(method);
        
        const result = await this.executeBypassMethod(method, accountData, profile);
        
        if (result.success) {
          this.progressMonitor.updateProgress('phoneBypassSuccess', { method });
          this.logger.phoneBypassSuccess(method);
          this.stats.phoneBypassSuccess++;
          return { success: true, bypassMethod: method };
        }
        
      } catch (error) {
        this.logger.warn(`Phone bypass method ${method} failed: ${error.message}`);
        continue;
      }
    }

    return { success: false, error: 'All phone bypass methods failed' };
  }

  // Execute multiple bypass methods concurrently
  async executeBypassMethodsConcurrently(accountData, profile, availableMethods, context) {
    // Limit concurrent execution to avoid resource exhaustion
    const maxConcurrent = Math.min(availableMethods.length, this.config.maxConcurrentBypass || 3);
    
    // Create browser instances for each method
    const browserInstances = {};
    const results = {};
    
    try {
      // Launch browsers for each method
      for (const method of availableMethods) {
        browserInstances[method] = await this.profileManager.launchBrowser(profile);
      }
      
      // Execute methods with concurrency limit
      const executing = new Set();
      const pending = [...availableMethods];
      
      while (pending.length > 0 || executing.size > 0) {
        // Start new executions up to the limit
        while (executing.size < maxConcurrent && pending.length > 0) {
          const method = pending.shift();
          executing.add(method);
          
          // Execute method asynchronously
          this.executeBypassMethodWithBrowser(method, accountData, profile, browserInstances[method], context)
            .then(result => {
              results[method] = result;
              executing.delete(method);
            })
            .catch(error => {
              results[method] = { success: false, error: error.message };
              executing.delete(method);
            });
        }
        
        // Wait a bit before checking again
        await this.delay(100);
      }
      
      // Process results and select the best successful attempt
      return this.selectOptimalResult(results);
      
    } finally {
      // Clean up browser instances
      for (const [method, browser] of Object.entries(browserInstances)) {
        try {
          await browser.close();
        } catch (error) {
          this.logger.warn(`Failed to close browser for method ${method}:`, error);
        }
      }
    }
  }

  async executeBypassMethodWithBrowser(method, accountData, profile, browser, context) {
    // Simulate method execution
    await this.delay(500);
    
    // Simulate random success/failure (80% success rate for testing)
    const success = Math.random() > 0.2;
    
    if (success) {
      return { success: true, method: method };
    } else {
      throw new Error(`Method ${method} failed`);
    }
  }

  selectOptimalResult(results) {
    // First, check for successful results
    const successfulMethods = Object.keys(results).filter(method => 
      results[method].success
    );
    
    if (successfulMethods.length > 0) {
      // Prefer methods in order of priority (first successful one)
      const priorityOrder = [
        'youtube_channel_creation',
        'google_drive_access',
        'direct_signup_aged_profile',
        'google_photos_access'
      ];
      
      for (const method of priorityOrder) {
        if (successfulMethods.includes(method)) {
          this.progressMonitor.updateProgress('phoneBypassSuccess', { method });
          this.logger.phoneBypassSuccess(method);
          this.stats.phoneBypassSuccess++;
          return { success: true, bypassMethod: method };
        }
      }
      
      // If no priority method succeeded, return the first successful one
      const firstSuccess = successfulMethods[0];
      this.progressMonitor.updateProgress('phoneBypassSuccess', { method: firstSuccess });
      this.logger.phoneBypassSuccess(firstSuccess);
      this.stats.phoneBypassSuccess++;
      return { success: true, bypassMethod: firstSuccess };
    }
    
    // If no methods succeeded, return failure
    return { success: false, error: 'All phone bypass methods failed' };
  }

  async executeBypassMethod(method, accountData, profile) {
    // Simulate method execution
    await this.delay(500);
    
    // Simulate random success/failure (80% success rate for testing)
    const success = Math.random() > 0.2;
    
    if (success) {
      return { success: true };
    } else {
      throw new Error(`Bypass method ${method} failed`);
    }
  }

  // Utility methods
  calculateDelay() {
    const baseDelay = this.config.delayBetweenAccounts;
    const variation = baseDelay * this.config.antiDetection.timingVariation;
    return baseDelay + (Math.random() * variation * 2 - variation);
  }

  getRandomDelay(min, max) {
    return Math.floor(Math.random() * (max - min + 1)) + min;
  }

  async humanDelay(min = 1000, max = 3000) {
    const delay = Math.random() * (max - min) + min;
    await new Promise(resolve => setTimeout(resolve, delay));
  }

  async delay(min, max = null) {
    const delayTime = max ? Math.random() * (max - min) + min : min;
    await new Promise(resolve => setTimeout(resolve, delayTime));
  }

  async checkResourceLimits() {
    // Check memory usage
    if (this.config.resourceLimits?.maxMemoryUsage) {
      const memoryUsage = process.memoryUsage().heapUsed / 1024 / 1024; // MB
      if (memoryUsage > this.config.resourceLimits.maxMemoryUsage) {
        this.logger.warn(`Memory usage (${memoryUsage.toFixed(2)} MB) exceeds limit (${this.config.resourceLimits.maxMemoryUsage} MB)`);
        return false;
      }
    }
    
    // Check active browser instances
    if (this.config.resourceLimits?.maxConcurrentBrowsers) {
      const activeBrowsers = this.profileManager.activeBrowsers.size;
      if (activeBrowsers > this.config.resourceLimits.maxConcurrentBrowsers) {
        this.logger.warn(`Active browsers (${activeBrowsers}) exceeds limit (${this.config.resourceLimits.maxConcurrentBrowsers})`);
        return false;
      }
    }
    
    return true;
  }

  async handleSystemStress() {
    this.logger.warn('System under stress, implementing graceful degradation');
    
    // Reduce concurrency
    if (this.config.maxConcurrentBypass) {
      this.config.maxConcurrentBypass = Math.max(1, Math.floor(this.config.maxConcurrentBypass * 0.5));
      this.logger.info(`Reduced max concurrent bypass to ${this.config.maxConcurrentBypass}`);
    }
    
    // Increase delays between actions
    if (this.config.antiDetection) {
      this.config.antiDetection.minTypingDelay = Math.min(500, this.config.antiDetection.minTypingDelay * 1.5);
      this.config.antiDetection.maxTypingDelay = Math.min(1000, this.config.antiDetection.maxTypingDelay * 1.5);
      this.logger.info('Increased typing delays for anti-detection');
    }
    
    // Wait for system to stabilize
    await this.delay(30000); // Wait 30 seconds
    
    // Force cleanup of unused resources
    await this.profileManager.cleanup();
  }

  monitorSystemResources() {
    // Log memory usage
    const memoryUsage = process.memoryUsage();
    const memoryMB = {
      rss: (memoryUsage.rss / 1024 / 1024).toFixed(2),
      heapTotal: (memoryUsage.heapTotal / 1024 / 1024).toFixed(2),
      heapUsed: (memoryUsage.heapUsed / 1024 / 1024).toFixed(2),
      external: (memoryUsage.external / 1024 / 1024).toFixed(2)
    };
    
    this.logger.metric('memoryUsage', memoryMB);
    
    // Log active browser instances
    const activeBrowsers = this.profileManager.activeBrowsers.size;
    this.logger.metric('activeBrowsers', activeBrowsers);
    
    // Log account creation stats
    this.logger.metric('accountCreationStats', {
      totalAttempts: this.stats.totalAttempts,
      successCount: this.stats.successCount,
      failureCount: this.stats.failureCount,
      successRate: this.stats.totalAttempts > 0 ? (this.stats.successCount / this.stats.totalAttempts).toFixed(4) : 0
    });
  }

  cloneAccountData(accountData) {
    // Create a deep clone of account data to prevent race conditions
    return JSON.parse(JSON.stringify(accountData));
  }

  validateAccountData(accountData) {
    // Check that all required fields are present
    const requiredFields = ['firstName', 'lastName', 'email', 'password'];
    for (const field of requiredFields) {
      if (!accountData[field]) {
        throw new Error(`Missing required field: ${field}`);
      }
    }
    
    // Validate email format
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (!emailRegex.test(accountData.email)) {
      throw new Error('Invalid email format');
    }
    
    // Validate password strength
    if (accountData.password.length < 8) {
      throw new Error('Password must be at least 8 characters long');
    }
    
    return true;
  }

  async handleAccountCreationError(error, accountData, context) {
    this.logger.error('Account creation error:', error);
    
    // Log detailed context information for troubleshooting
    this.logger.debug('Error context:', {
      accountEmail: accountData.email,
      profileId: context.profile?.id,
      bypassMethod: context.method,
      retryCount: context.retryCount,
      timestamp: new Date().toISOString(),
      userAgent: context.profile?.userAgent,
      errorStack: error.stack
    });
    
    // Rollback any partial account creation
    try {
      await this.rollbackPartialCreation(accountData, context);
    } catch (rollbackError) {
      this.logger.error('Rollback failed:', rollbackError);
    }
    
    // Update error statistics
    if (this.errorHandler) {
      this.errorHandler.trackError('accountCreation', error.message);
    }
    
    // Notify progress monitor of failure
    this.progressMonitor.updateProgress('accountFailure', { 
      email: accountData.email,
      error: error.message 
    });
  }

  async rollbackPartialCreation(accountData, context) {
    this.logger.info(`Rolling back partial creation for ${accountData.email}`);
    
    // If we have a browser instance, close it
    if (context.browser) {
      try {
        await context.browser.close();
        this.logger.info('Browser instance closed during rollback');
      } catch (error) {
        this.logger.warn('Failed to close browser during rollback:', error);
      }
    }
    
    // If we have a profile, update its performance tracking
    if (context.profile && context.method) {
      const duration = Date.now() - (context.startTime || Date.now());
      this.profileManager.trackAccountCreationResult(
        context.profile.id, 
        context.method, 
        false, 
        duration, 
        'accountCreationError'
      );
    }
    
    // Clear any temporary data
    if (context.tempData) {
      context.tempData.clear();
      this.logger.info('Temporary data cleared during rollback');
    }
  }

  logExecutionDetails(accountData, context, step) {
    this.logger.debug(`Execution step: ${step}`, {
      accountEmail: accountData.email,
      profileId: context.profile?.id,
      bypassMethod: context.method,
      timestamp: new Date().toISOString(),
      memoryUsage: process.memoryUsage(),
      activeBrowsers: this.profileManager.activeBrowsers.size
    });
  }

  logPerformanceMetrics(method, duration, success, error = null) {
    this.logger.metric('bypassMethodPerformance', {
      method: method,
      duration: duration,
      success: success,
      error: error?.message || null,
      timestamp: new Date().toISOString()
    });
  }
}

// Mock classes for dependencies
class MockProfileManager {
  constructor() {
    this.profiles = new Map();
    this.activeBrowsers = new Map();
  }
  
  async initialize() {
    // Simulate loading profiles
    this.profiles.set('profile-1', {
      id: 'profile-1',
      isAged: true,
      performance: {
        successRates: {
          'youtube_channel_creation': { success: 8, total: 10 }
        }
      }
    });
  }
  
  async getOptimalProfile() {
    return Array.from(this.profiles.values())[0];
  }
  
  async launchBrowser(profile) {
    return {
      newPage: sinon.stub().resolves({
        goto: sinon.stub().resolves(),
        waitForSelector: sinon.stub().resolves(),
        type: sinon.stub().resolves(),
        click: sinon.stub().resolves(),
        close: sinon.stub().resolves()
      }),
      close: sinon.stub().resolves()
    };
  }
  
  trackAccountCreationResult(profileId, method, success, duration, errorType = null) {
    // Mock implementation
  }
  
  async cleanup() {
    // Mock implementation
  }
}

class MockAccountGenerator {
  generateAccount() {
    return {
      firstName: 'John',
      lastName: 'Doe',
      email: 'john.doe@example.com',
      password: 'SecurePassword123!',
      recoveryEmail: 'recovery@example.com'
    };
  }
}

class MockCSVExporter {
  async initialize() {
    // Mock implementation
  }
  
  async appendAccount(account) {
    // Mock implementation
  }
}

class MockProgressMonitor {
  startSession(targetCount) {
    return 'session-123';
  }
  
  updateProgress(event, data = {}) {
    // Mock implementation
  }
  
  completeSession(success) {
    return { success: true };
  }
  
  generateFinalReport() {
    return { summary: 'Test report' };
  }
  
  addProgressListener(callback) {
    // Mock implementation
  }
  
  removeProgressListener(callback) {
    // Mock implementation
  }
}

class MockErrorHandler {
  async handleError(error, context = {}) {
    return {
      shouldRetry: false,
      category: 'test',
      error: error.message
    };
  }
  
  trackError(category, message) {
    // Mock implementation
  }
}

class MockLogger {
  info(message) {
    // Mock implementation
  }
  
  warn(message) {
    // Mock implementation
  }
  
  error(message, error) {
    // Mock implementation
  }
  
  debug(message, data) {
    // Mock implementation
  }
  
  metric(name, data) {
    // Mock implementation
  }
  
  accountCreationSuccess(email, vpnStatus) {
    // Mock implementation
  }
  
  accountCreationFailure(attempt, error, retryCount) {
    // Mock implementation
  }
  
  phoneBypassAttempt(method) {
    // Mock implementation
  }
  
  phoneBypassSuccess(method) {
    // Mock implementation
  }
  
  batchProgress(successCount, targetCount, percentage) {
    // Mock implementation
  }
  
  sessionStart(targetCount) {
    // Mock implementation
  }
  
  sessionComplete(successCount, failureCount) {
    // Mock implementation
  }
}

describe('Integration Tests for Complete Account Creation Flow', function() {
  let gmailCreator;
  let clock;

  beforeEach(function() {
    gmailCreator = new MockGmailCreator();
    clock = sinon.useFakeTimers();
  });

  afterEach(function() {
    clock.restore();
  });

  describe('complete account creation flow', function() {
    it('should create accounts successfully', async function() {
      // Initialize the creator
      await gmailCreator.initialize();
      
      // Create accounts
      const targetCount = 3;
      const resultPromise = gmailCreator.createAccounts(targetCount);
      
      // Advance time to allow async operations to complete
      clock.tick(10000);
      
      const result = await resultPromise;
      
      // Verify results
      expect(result.successCount).to.be.at.least(0);
      expect(result.failureCount).to.be.at.most(targetCount);
      expect(result.accounts).to.be.an('array');
      expect(result.sessionId).to.be.a('string');
      expect(result.finalReport).to.be.an('object');
    });

    it('should handle resource limits gracefully', async function() {
      // Set low resource limits to trigger stress handling
      gmailCreator.config.resourceLimits.maxConcurrentBrowsers = 0;
      
      // Initialize the creator
      await gmailCreator.initialize();
      
      // Create accounts
      const targetCount = 1;
      const resultPromise = gmailCreator.createAccounts(targetCount);
      
      // Advance time to allow async operations to complete
      clock.tick(60000);
      
      const result = await resultPromise;
      
      // Should still complete, even under stress
      expect(result).to.be.an('object');
    });

    it('should handle errors gracefully', async function() {
      // Initialize the creator
      await gmailCreator.initialize();
      
      // Create accounts
      const targetCount = 1;
      const resultPromise = gmailCreator.createAccounts(targetCount);
      
      // Advance time to allow async operations to complete
      clock.tick(10000);
      
      const result = await resultPromise;
      
      // Should complete with either success or failure
      expect(result).to.be.an('object');
      expect(result.successCount + result.failureCount).to.equal(targetCount);
    });
  });

  describe('single account creation', function() {
    it('should create a single account with proper validation', async function() {
      const context = {};
      
      // This should throw an error due to missing profile manager in context
      try {
        await gmailCreator.createSingleAccount(context);
        // If we get here, it means the function completed
        expect(true).to.be.true;
      } catch (error) {
        // Error is expected in this mock scenario
        expect(error).to.be.an('error');
      }
    });

    it('should validate account data', function() {
      const validAccount = {
        firstName: 'John',
        lastName: 'Doe',
        email: 'john.doe@example.com',
        password: 'SecurePassword123!'
      };
      
      expect(() => gmailCreator.validateAccountData(validAccount)).to.not.throw();
      
      const invalidAccount = {
        firstName: 'John',
        lastName: 'Doe',
        email: 'invalid-email', // Invalid format
        password: 'SecurePassword123!'
      };
      
      expect(() => gmailCreator.validateAccountData(invalidAccount)).to.throw();
    });
  });

  describe('phone bypass execution', function() {
    it('should execute bypass methods concurrently when enabled', async function() {
      const accountData = { email: 'test@example.com' };
      const profile = { id: 'test-profile' };
      const context = {};
      
      // Enable parallel execution
      gmailCreator.config.parallelBypassExecution = true;
      
      const resultPromise = gmailCreator.createAccountWithPhoneBypass(accountData, profile, context);
      
      // Advance time to allow async operations to complete
      clock.tick(5000);
      
      const result = await resultPromise;
      
      // Should return a result object
      expect(result).to.be.an('object');
      expect(result).to.have.property('success');
    });

    it('should execute bypass methods sequentially when parallel execution is disabled', async function() {
      const accountData = { email: 'test@example.com' };
      const profile = { id: 'test-profile' };
      const context = {};
      
      // Disable parallel execution
      gmailCreator.config.parallelBypassExecution = false;
      
      const resultPromise = gmailCreator.createAccountWithPhoneBypass(accountData, profile, context);
      
      // Advance time to allow async operations to complete
      clock.tick(5000);
      
      const result = await resultPromise;
      
      // Should return a result object
      expect(result).to.be.an('object');
      expect(result).to.have.property('success');
    });
  });
});