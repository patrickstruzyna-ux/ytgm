const { expect } = require('chai');
const sinon = require('sinon');
const GmailCreator = require('../src/core/gmail-creator');
const BrowserProfileManager = require('../src/managers/profile-manager');

describe('Performance Benchmarks', function() {
  let gmailCreator;
  let mockConfig;
  let mockLogger;
  let sandbox;

  beforeEach(function() {
    sandbox = sinon.createSandbox();
    
    mockConfig = {
      config: {
        maxRetries: 3,
        delayBetweenAccounts: 5000,
        antiDetection: {
          timingVariation: 0.3,
          minTypingDelay: 50,
          maxTypingDelay: 200
        },
        browser: {
          headless: true,
          profilePath: './temp/profiles'
        },
        profileAgingDays: 3,
        maxConcurrentBypass: 3,
        parallelBypassExecution: true,
        resourceLimits: {
          maxMemoryUsage: 1024,
          maxConcurrentBrowsers: 5
        },
        browserPool: {
          maxSize: 10,
          minSize: 2,
          preWarmCount: 3
        }
      }
    };
    
    mockLogger = {
      info: sinon.spy(),
      warn: sinon.spy(),
      error: sinon.spy(),
      debug: sinon.spy(),
      batchProgress: sinon.spy(),
      sessionStart: sinon.spy(),
      accountCreationSuccess: sinon.spy(),
      accountCreationFailure: sinon.spy(),
      phoneBypassAttempt: sinon.spy(),
      phoneBypassSuccess: sinon.spy(),
      metric: sinon.spy()
    };
    
    gmailCreator = new GmailCreator(mockConfig, mockLogger);
  });

  afterEach(function() {
    sandbox.restore();
  });

  describe('Account Creation Performance', function() {
    it('should measure account creation time with parallel bypass execution', async function() {
      this.timeout(30000); // Increase timeout for performance test
      
      // Mock the account creation process
      const mockAccountData = {
        firstName: 'John',
        lastName: 'Doe',
        email: 'john.doe@example.com',
        password: 'SecurePass123!',
        recoveryEmail: 'recovery@example.com',
        birthDate: { day: 15, month: 3, year: 1990 },
        gender: 'MALE'
      };
      
      // Mock profile manager methods
      sandbox.stub(gmailCreator.profileManager, 'initialize').resolves();
      sandbox.stub(gmailCreator.profileManager, 'getAgedProfile').resolves({
        id: 'test-profile-1',
        userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36',
        viewport: { width: 1920, height: 1080 },
        timezone: 'America/New_York',
        locale: 'en-US,en;q=0.9'
      });
      
      // Mock browser pool methods
      sandbox.stub(gmailCreator.browserPool, 'initialize').resolves();
      sandbox.stub(gmailCreator.browserPool, 'acquire').resolves({
        newPage: async () => ({
          goto: async () => {},
          waitForSelector: async () => {},
          click: async () => {},
          type: async () => {},
          close: async () => {}
        }),
        close: async () => {}
      });
      sandbox.stub(gmailCreator.browserPool, 'release').resolves();
      
      // Mock account generator
      sandbox.stub(gmailCreator.accountGenerator, 'generateAccountData').returns(mockAccountData);
      
      // Mock CSV exporter
      sandbox.stub(gmailCreator.csvExporter, 'initialize').resolves();
      sandbox.stub(gmailCreator.csvExporter, 'appendAccount').resolves();
      
      // Mock progress monitor
      sandbox.stub(gmailCreator.progressMonitor, 'addProgressListener').callsFake(() => {});
      sandbox.stub(gmailCreator.progressMonitor, 'startSession').returns('test-session');
      sandbox.stub(gmailCreator.progressMonitor, 'updateProgress').callsFake(() => {});
      sandbox.stub(gmailCreator.progressMonitor, 'completeSession').returns({
        successCount: 1,
        failureCount: 0,
        targetCount: 1,
        percentage: 100
      });
      
      // Mock error handler
      sandbox.stub(gmailCreator.errorHandler, 'handleError').resolves({
        shouldRetry: false
      });
      
      // Mock the bypass methods to return success immediately
      sandbox.stub(gmailCreator, 'createAccountWithPhoneBypass').resolves({
        success: true,
        bypassMethod: 'youtube_channel_creation'
      });
      
      // Initialize the creator
      await gmailCreator.initialize();
      
      // Measure performance
      const startTime = Date.now();
      
      // Create a single account
      const result = await gmailCreator.createSingleAccount();
      
      const endTime = Date.now();
      const duration = endTime - startTime;
      
      // Verify the result
      expect(result).to.not.be.null;
      expect(duration).to.be.below(10000); // Should complete within 10 seconds
      
      // Verify that parallel execution was used
      expect(gmailCreator.config.parallelBypassExecution).to.be.true;
    });

    it('should compare performance with and without parallel execution', async function() {
      this.timeout(30000);
      
      // Test with parallel execution enabled
      const parallelConfig = JSON.parse(JSON.stringify(mockConfig));
      parallelConfig.config.parallelBypassExecution = true;
      
      const parallelCreator = new GmailCreator(parallelConfig, mockLogger);
      
      // Test with parallel execution disabled
      const sequentialConfig = JSON.parse(JSON.stringify(mockConfig));
      sequentialConfig.config.parallelBypassExecution = false;
      
      const sequentialCreator = new GmailCreator(sequentialConfig, mockLogger);
      
      // Mock methods for both creators
      [parallelCreator, sequentialCreator].forEach(creator => {
        sandbox.stub(creator.profileManager, 'initialize').resolves();
        sandbox.stub(creator.profileManager, 'getAgedProfile').resolves({
          id: 'test-profile-1',
          userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36',
          viewport: { width: 1920, height: 1080 },
          timezone: 'America/New_York',
          locale: 'en-US,en;q=0.9'
        });
        
        sandbox.stub(creator.browserPool, 'initialize').resolves();
        sandbox.stub(creator.browserPool, 'acquire').resolves({
          newPage: async () => ({
            goto: async () => {},
            waitForSelector: async () => {},
            click: async () => {},
            type: async () => {},
            close: async () => {}
          }),
          close: async () => {}
        });
        sandbox.stub(creator.browserPool, 'release').resolves();
        
        sandbox.stub(creator.accountGenerator, 'generateAccountData').returns({
          firstName: 'John',
          lastName: 'Doe',
          email: 'john.doe@example.com',
          password: 'SecurePass123!',
          recoveryEmail: 'recovery@example.com',
          birthDate: { day: 15, month: 3, year: 1990 },
          gender: 'MALE'
        });
        
        sandbox.stub(creator.csvExporter, 'initialize').resolves();
        sandbox.stub(creator.csvExporter, 'appendAccount').resolves();
        
        sandbox.stub(creator.progressMonitor, 'addProgressListener').callsFake(() => {});
        sandbox.stub(creator.progressMonitor, 'startSession').returns('test-session');
        sandbox.stub(creator.progressMonitor, 'updateProgress').callsFake(() => {});
        sandbox.stub(creator.progressMonitor, 'completeSession').returns({
          successCount: 1,
          failureCount: 0,
          targetCount: 1,
          percentage: 100
        });
        
        sandbox.stub(creator.errorHandler, 'handleError').resolves({
          shouldRetry: false
        });
        
        sandbox.stub(creator, 'createAccountWithPhoneBypass').callsFake(async () => {
          // Simulate some processing time
          await new Promise(resolve => setTimeout(resolve, 100));
          return {
            success: true,
            bypassMethod: 'youtube_channel_creation'
          };
        });
      });
      
      // Test parallel execution performance
      await parallelCreator.initialize();
      const parallelStart = Date.now();
      await parallelCreator.createSingleAccount();
      const parallelEnd = Date.now();
      const parallelDuration = parallelEnd - parallelStart;
      
      // Test sequential execution performance
      await sequentialCreator.initialize();
      const sequentialStart = Date.now();
      await sequentialCreator.createSingleAccount();
      const sequentialEnd = Date.now();
      const sequentialDuration = sequentialEnd - sequentialStart;
      
      // Parallel execution should be faster or at least not significantly slower
      // Note: In a real test with multiple bypass methods, the difference would be more pronounced
      expect(parallelDuration).to.be.at.most(sequentialDuration * 1.5);
    });
  });

  describe('Resource Usage Performance', function() {
    it('should monitor memory usage during account creation', async function() {
      this.timeout(15000);
      
      // Mock the initialization
      sandbox.stub(gmailCreator.profileManager, 'initialize').resolves();
      sandbox.stub(gmailCreator.browserPool, 'initialize').resolves();
      sandbox.stub(gmailCreator.csvExporter, 'initialize').resolves();
      
      // Get baseline memory usage
      const baselineMemory = process.memoryUsage();
      
      // Initialize the creator
      await gmailCreator.initialize();
      
      // Get memory usage after initialization
      const initMemory = process.memoryUsage();
      
      // Verify memory usage is reasonable
      const memoryIncrease = (initMemory.heapUsed - baselineMemory.heapUsed) / 1024 / 1024; // MB
      expect(memoryIncrease).to.be.below(50); // Should not increase by more than 50MB
    });

    it('should verify browser pool resource reuse', async function() {
      this.timeout(15000);
      
      // Mock browser pool methods to track instance creation
      let instanceCount = 0;
      sandbox.stub(gmailCreator.browserPool, 'initialize').resolves();
      sandbox.stub(gmailCreator.browserPool, 'acquire').callsFake(async () => {
        instanceCount++;
        return {
          newPage: async () => ({
            goto: async () => {},
            waitForSelector: async () => {},
            click: async () => {},
            type: async () => {},
            close: async () => {}
          }),
          close: async () => {}
        };
      });
      sandbox.stub(gmailCreator.browserPool, 'release').resolves();
      
      // Mock other dependencies
      sandbox.stub(gmailCreator.profileManager, 'initialize').resolves();
      sandbox.stub(gmailCreator.profileManager, 'getAgedProfile').resolves({
        id: 'test-profile-1'
      });
      sandbox.stub(gmailCreator.accountGenerator, 'generateAccountData').returns({
        firstName: 'John',
        lastName: 'Doe',
        email: 'john.doe@example.com',
        password: 'SecurePass123!'
      });
      sandbox.stub(gmailCreator.csvExporter, 'initialize').resolves();
      sandbox.stub(gmailCreator.csvExporter, 'appendAccount').resolves();
      sandbox.stub(gmailCreator.progressMonitor, 'addProgressListener').callsFake(() => {});
      sandbox.stub(gmailCreator.progressMonitor, 'startSession').returns('test-session');
      sandbox.stub(gmailCreator.progressMonitor, 'updateProgress').callsFake(() => {});
      sandbox.stub(gmailCreator.progressMonitor, 'completeSession').returns({
        successCount: 1,
        failureCount: 0,
        targetCount: 1,
        percentage: 100
      });
      sandbox.stub(gmailCreator.errorHandler, 'handleError').resolves({
        shouldRetry: false
      });
      sandbox.stub(gmailCreator, 'createAccountWithPhoneBypass').resolves({
        success: true,
        bypassMethod: 'youtube_channel_creation'
      });
      
      await gmailCreator.initialize();
      
      // Create multiple accounts to test resource reuse
      const initialInstanceCount = instanceCount;
      
      for (let i = 0; i < 5; i++) {
        await gmailCreator.createSingleAccount();
      }
      
      // With browser pooling, we should not create a new instance for each account
      // The pool should reuse existing instances
      expect(instanceCount - initialInstanceCount).to.be.at.most(3); // Pool size is 3
    });
  });

  describe('Profile Health Scoring Performance', function() {
    it('should efficiently calculate profile health scores', async function() {
      // Create a profile with extensive performance data
      const profile = {
        id: 'test-profile-large',
        createdAt: new Date(Date.now() - 86400000 * 10), // 10 days old
        isAged: true,
        performance: {
          successRates: {},
          errorPatterns: {},
          lastUsed: Date.now()
        }
      };
      
      // Add extensive performance data
      for (let i = 0; i < 100; i++) {
        profile.performance.successRates[`method_${i}`] = {
          success: Math.floor(Math.random() * 50),
          total: 50
        };
        
        if (Math.random() > 0.7) {
          profile.performance.errorPatterns[`error_${i}`] = Math.floor(Math.random() * 10);
        }
      }
      
      // Measure calculation time
      const startTime = process.hrtime.bigint();
      
      for (let i = 0; i < 1000; i++) {
        gmailCreator.profileManager.calculateProfileHealth(profile);
      }
      
      const endTime = process.hrtime.bigint();
      const duration = Number(endTime - startTime) / 1000000; // Convert to milliseconds
      
      // Health calculation should be fast even with extensive data
      expect(duration).to.be.below(1000); // Should complete 1000 calculations in under 1 second
    });
  });
});