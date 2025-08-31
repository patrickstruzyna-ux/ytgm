const { expect } = require('chai');
const sinon = require('sinon');
const GmailCreator = require('../src/core/gmail-creator');
const BrowserProfileManager = require('../src/managers/profile-manager');

describe('Stress Tests', function() {
  let gmailCreator;
  let mockConfig;
  let mockLogger;
  let sandbox;

  beforeEach(function() {
    sandbox = sinon.createSandbox();
    
    mockConfig = {
      config: {
        maxRetries: 3,
        delayBetweenAccounts: 1000, // Reduced for testing
        antiDetection: {
          timingVariation: 0.1,
          minTypingDelay: 10,
          maxTypingDelay: 50
        },
        browser: {
          headless: true,
          profilePath: './temp/profiles'
        },
        profileAgingDays: 1,
        maxConcurrentBypass: 5, // Increased for stress testing
        parallelBypassExecution: true,
        resourceLimits: {
          maxMemoryUsage: 2048, // Increased for stress testing
          maxConcurrentBrowsers: 10
        },
        browserPool: {
          maxSize: 15,
          minSize: 3,
          preWarmCount: 5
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

  describe('High Concurrency Account Creation', function() {
    it('should handle 20 concurrent account creation requests', async function() {
      this.timeout(60000); // 1 minute timeout for stress test
      
      // Mock all dependencies to handle concurrent requests
      sandbox.stub(gmailCreator.profileManager, 'initialize').resolves();
      sandbox.stub(gmailCreator.profileManager, 'getAgedProfile').callsFake(async () => {
        // Simulate some delay to make it more realistic
        await new Promise(resolve => setTimeout(resolve, 10));
        return {
          id: `profile-${Math.random()}`,
          userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36',
          viewport: { width: 1920, height: 1080 },
          timezone: 'America/New_York',
          locale: 'en-US,en;q=0.9'
        };
      });
      
      sandbox.stub(gmailCreator.browserPool, 'initialize').resolves();
      sandbox.stub(gmailCreator.browserPool, 'acquire').callsFake(async () => {
        // Simulate browser acquisition delay
        await new Promise(resolve => setTimeout(resolve, 5));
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
      
      sandbox.stub(gmailCreator.accountGenerator, 'generateAccountData').callsFake(() => {
        return {
          firstName: 'John',
          lastName: 'Doe',
          email: `john.doe${Math.floor(Math.random() * 10000)}@example.com`,
          password: 'SecurePass123!',
          recoveryEmail: 'recovery@example.com',
          birthDate: { day: 15, month: 3, year: 1990 },
          gender: 'MALE'
        };
      });
      
      sandbox.stub(gmailCreator.csvExporter, 'initialize').resolves();
      sandbox.stub(gmailCreator.csvExporter, 'appendAccount').resolves();
      
      sandbox.stub(gmailCreator.progressMonitor, 'addProgressListener').callsFake(() => {});
      sandbox.stub(gmailCreator.progressMonitor, 'startSession').returns('stress-test-session');
      sandbox.stub(gmailCreator.progressMonitor, 'updateProgress').callsFake(() => {});
      sandbox.stub(gmailCreator.progressMonitor, 'completeSession').returns({
        successCount: 20,
        failureCount: 0,
        targetCount: 20,
        percentage: 100
      });
      
      sandbox.stub(gmailCreator.errorHandler, 'handleError').resolves({
        shouldRetry: false
      });
      
      sandbox.stub(gmailCreator, 'createAccountWithPhoneBypass').callsFake(async () => {
        // Simulate account creation process with some delay
        await new Promise(resolve => setTimeout(resolve, 50));
        return {
          success: true,
          bypassMethod: 'youtube_channel_creation'
        };
      });
      
      // Initialize the creator
      await gmailCreator.initialize();
      
      // Create multiple accounts concurrently
      const creationPromises = [];
      for (let i = 0; i < 20; i++) {
        creationPromises.push(gmailCreator.createSingleAccount());
      }
      
      // Wait for all creations to complete
      const results = await Promise.all(creationPromises);
      
      // Verify all accounts were created successfully
      expect(results).to.have.lengthOf(20);
      results.forEach(result => {
        expect(result).to.not.be.null;
        expect(result.email).to.include('@example.com');
      });
      
      // Verify that the system handled the concurrency
      expect(gmailCreator.browserPool.acquire.callCount).to.be.at.least(20);
      expect(gmailCreator.browserPool.release.callCount).to.be.at.least(20);
    });

    it('should maintain performance under sustained load', async function() {
      this.timeout(120000); // 2 minute timeout for sustained load test
      
      // Mock dependencies
      sandbox.stub(gmailCreator.profileManager, 'initialize').resolves();
      sandbox.stub(gmailCreator.profileManager, 'getAgedProfile').callsFake(async () => {
        await new Promise(resolve => setTimeout(resolve, 5));
        return {
          id: `profile-${Math.random()}`,
          userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36',
          viewport: { width: 1920, height: 1080 },
          timezone: 'America/New_York',
          locale: 'en-US,en;q=0.9'
        };
      });
      
      sandbox.stub(gmailCreator.browserPool, 'initialize').resolves();
      sandbox.stub(gmailCreator.browserPool, 'acquire').callsFake(async () => {
        await new Promise(resolve => setTimeout(resolve, 2));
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
      
      sandbox.stub(gmailCreator.accountGenerator, 'generateAccountData').callsFake(() => {
        return {
          firstName: 'John',
          lastName: 'Doe',
          email: `john.doe${Math.floor(Math.random() * 10000)}@example.com`,
          password: 'SecurePass123!',
          recoveryEmail: 'recovery@example.com',
          birthDate: { day: 15, month: 3, year: 1990 },
          gender: 'MALE'
        };
      });
      
      sandbox.stub(gmailCreator.csvExporter, 'initialize').resolves();
      sandbox.stub(gmailCreator.csvExporter, 'appendAccount').resolves();
      
      sandbox.stub(gmailCreator.progressMonitor, 'addProgressListener').callsFake(() => {});
      sandbox.stub(gmailCreator.progressMonitor, 'startSession').returns('sustained-load-session');
      sandbox.stub(gmailCreator.progressMonitor, 'updateProgress').callsFake(() => {});
      sandbox.stub(gmailCreator.progressMonitor, 'completeSession').returns({
        successCount: 50,
        failureCount: 0,
        targetCount: 50,
        percentage: 100
      });
      
      sandbox.stub(gmailCreator.errorHandler, 'handleError').resolves({
        shouldRetry: false
      });
      
      sandbox.stub(gmailCreator, 'createAccountWithPhoneBypass').callsFake(async () => {
        // Simulate account creation process
        await new Promise(resolve => setTimeout(resolve, 30));
        return {
          success: Math.random() > 0.1, // 90% success rate
          bypassMethod: ['youtube_channel_creation', 'google_drive_access', 'direct_signup_aged_profile'][Math.floor(Math.random() * 3)]
        };
      });
      
      await gmailCreator.initialize();
      
      // Create accounts in batches to simulate sustained load
      const totalAccounts = 50;
      const batchSize = 10;
      const results = [];
      
      for (let batch = 0; batch < totalAccounts; batch += batchSize) {
        const batchPromises = [];
        const currentBatchSize = Math.min(batchSize, totalAccounts - batch);
        
        for (let i = 0; i < currentBatchSize; i++) {
          batchPromises.push(gmailCreator.createSingleAccount());
        }
        
        const batchResults = await Promise.all(batchPromises);
        results.push(...batchResults);
        
        // Small delay between batches to simulate realistic usage
        await new Promise(resolve => setTimeout(resolve, 100));
      }
      
      // Verify results
      expect(results).to.have.lengthOf(totalAccounts);
      
      // Check that success rate is acceptable (at least 80%)
      const successfulCreations = results.filter(result => result !== null).length;
      const successRate = successfulCreations / totalAccounts;
      expect(successRate).to.be.at.least(0.8);
      
      // Verify resource usage stayed within limits
      const finalStats = gmailCreator.getStats();
      expect(finalStats.totalAttempts).to.equal(totalAccounts);
    });
  });

  describe('Resource Limit Stress Testing', function() {
    it('should handle resource limits gracefully under extreme load', async function() {
      this.timeout(60000);
      
      // Configure for extreme resource limits
      const extremeConfig = JSON.parse(JSON.stringify(mockConfig));
      extremeConfig.config.resourceLimits.maxConcurrentBrowsers = 3;
      extremeConfig.config.browserPool.maxSize = 5;
      extremeConfig.config.maxConcurrentBypass = 2;
      
      const extremeCreator = new GmailCreator(extremeConfig, mockLogger);
      
      // Mock dependencies with failure injection
      sandbox.stub(extremeCreator.profileManager, 'initialize').resolves();
      sandbox.stub(extremeCreator.profileManager, 'getAgedProfile').callsFake(async () => {
        // Occasionally simulate profile unavailability
        if (Math.random() < 0.1) {
          throw new Error('Profile temporarily unavailable');
        }
        await new Promise(resolve => setTimeout(resolve, 5));
        return {
          id: `profile-${Math.random()}`,
          userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36',
          viewport: { width: 1920, height: 1080 },
          timezone: 'America/New_York',
          locale: 'en-US,en;q=0.9'
        };
      });
      
      sandbox.stub(extremeCreator.browserPool, 'initialize').resolves();
      let acquireCount = 0;
      sandbox.stub(extremeCreator.browserPool, 'acquire').callsFake(async () => {
        acquireCount++;
        // Occasionally simulate resource exhaustion
        if (acquireCount % 7 === 0) {
          throw new Error('Resource temporarily unavailable');
        }
        await new Promise(resolve => setTimeout(resolve, 2));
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
      sandbox.stub(extremeCreator.browserPool, 'release').resolves();
      
      sandbox.stub(extremeCreator.accountGenerator, 'generateAccountData').callsFake(() => {
        return {
          firstName: 'John',
          lastName: 'Doe',
          email: `john.doe${Math.floor(Math.random() * 10000)}@example.com`,
          password: 'SecurePass123!',
          recoveryEmail: 'recovery@example.com',
          birthDate: { day: 15, month: 3, year: 1990 },
          gender: 'MALE'
        };
      });
      
      sandbox.stub(extremeCreator.csvExporter, 'initialize').resolves();
      sandbox.stub(extremeCreator.csvExporter, 'appendAccount').resolves();
      
      sandbox.stub(extremeCreator.progressMonitor, 'addProgressListener').callsFake(() => {});
      sandbox.stub(extremeCreator.progressMonitor, 'startSession').returns('extreme-load-session');
      sandbox.stub(extremeCreator.progressMonitor, 'updateProgress').callsFake(() => {});
      sandbox.stub(extremeCreator.progressMonitor, 'completeSession').returns({
        successCount: 25,
        failureCount: 5,
        targetCount: 30,
        percentage: 100
      });
      
      // Mock error handler to simulate recovery
      sandbox.stub(extremeCreator.errorHandler, 'handleError').callsFake(async (error, context) => {
        // Simulate recovery after a few retries
        if (context.retryCount < 2) {
          return {
            shouldRetry: true,
            retryCount: context.retryCount + 1,
            delay: 100,
            category: 'resource',
            recoveryResult: null
          };
        }
        return {
          shouldRetry: false,
          category: 'resource',
          error: error.message
        };
      });
      
      sandbox.stub(extremeCreator, 'createAccountWithPhoneBypass').callsFake(async () => {
        // Simulate occasional failures
        if (Math.random() < 0.2) {
          throw new Error('Temporary service error');
        }
        await new Promise(resolve => setTimeout(resolve, 20));
        return {
          success: true,
          bypassMethod: 'youtube_channel_creation'
        };
      });
      
      await extremeCreator.initialize();
      
      // Create accounts under extreme conditions
      const creationPromises = [];
      for (let i = 0; i < 30; i++) {
        creationPromises.push(extremeCreator.createSingleAccount());
      }
      
      const results = await Promise.allSettled(creationPromises);
      
      // Verify that the system handled the extreme load gracefully
      const successfulResults = results.filter(result => 
        result.status === 'fulfilled' && result.value !== null
      );
      
      const failedResults = results.filter(result => result.status === 'rejected');
      
      // Should have some successful results even under extreme load
      expect(successfulResults.length).to.be.at.least(20);
      
      // Should not have catastrophic failure
      expect(failedResults.length).to.be.below(15);
      
      // Verify that error handling was invoked
      expect(extremeCreator.errorHandler.handleError.callCount).to.be.above(0);
    });
  });

  describe('Memory and Performance Under Stress', function() {
    it('should maintain acceptable memory usage during stress testing', async function() {
      this.timeout(90000);
      
      // Mock dependencies
      sandbox.stub(gmailCreator.profileManager, 'initialize').resolves();
      sandbox.stub(gmailCreator.profileManager, 'getAgedProfile').callsFake(async () => {
        await new Promise(resolve => setTimeout(resolve, 1));
        return {
          id: `profile-${Math.floor(Math.random() * 1000)}`,
          userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36',
          viewport: { width: 1920, height: 1080 },
          timezone: 'America/New_York',
          locale: 'en-US,en;q=0.9'
        };
      });
      
      sandbox.stub(gmailCreator.browserPool, 'initialize').resolves();
      sandbox.stub(gmailCreator.browserPool, 'acquire').callsFake(async () => {
        await new Promise(resolve => setTimeout(resolve, 1));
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
      
      sandbox.stub(gmailCreator.accountGenerator, 'generateAccountData').callsFake(() => {
        return {
          firstName: 'John',
          lastName: 'Doe',
          email: `john.doe${Math.floor(Math.random() * 100000)}@example.com`,
          password: 'SecurePass123!',
          recoveryEmail: 'recovery@example.com',
          birthDate: { day: 15, month: 3, year: 1990 },
          gender: 'MALE'
        };
      });
      
      sandbox.stub(gmailCreator.csvExporter, 'initialize').resolves();
      sandbox.stub(gmailCreator.csvExporter, 'appendAccount').resolves();
      
      sandbox.stub(gmailCreator.progressMonitor, 'addProgressListener').callsFake(() => {});
      sandbox.stub(gmailCreator.progressMonitor, 'startSession').returns('memory-stress-session');
      sandbox.stub(gmailCreator.progressMonitor, 'updateProgress').callsFake(() => {});
      sandbox.stub(gmailCreator.progressMonitor, 'completeSession').returns({
        successCount: 100,
        failureCount: 0,
        targetCount: 100,
        percentage: 100
      });
      
      sandbox.stub(gmailCreator.errorHandler, 'handleError').resolves({
        shouldRetry: false
      });
      
      sandbox.stub(gmailCreator, 'createAccountWithPhoneBypass').callsFake(async () => {
        // Simulate account creation with small memory footprint
        await new Promise(resolve => setTimeout(resolve, 10));
        return {
          success: true,
          bypassMethod: 'youtube_channel_creation'
        };
      });
      
      await gmailCreator.initialize();
      
      // Monitor memory usage throughout the test
      const memorySnapshots = [];
      const baselineMemory = process.memoryUsage();
      
      // Function to capture memory usage
      const captureMemory = () => {
        const memory = process.memoryUsage();
        memorySnapshots.push({
          heapUsed: memory.heapUsed,
          heapTotal: memory.heapTotal,
          rss: memory.rss,
          timestamp: Date.now()
        });
      };
      
      // Capture baseline
      captureMemory();
      
      // Create accounts in waves to monitor memory
      const totalAccounts = 100;
      const waveSize = 10;
      const results = [];
      
      for (let wave = 0; wave < totalAccounts; wave += waveSize) {
        // Capture memory before wave
        captureMemory();
        
        const wavePromises = [];
        const currentWaveSize = Math.min(waveSize, totalAccounts - wave);
        
        for (let i = 0; i < currentWaveSize; i++) {
          wavePromises.push(gmailCreator.createSingleAccount());
        }
        
        const waveResults = await Promise.all(wavePromises);
        results.push(...waveResults);
        
        // Capture memory after wave
        captureMemory();
        
        // Small delay between waves
        await new Promise(resolve => setTimeout(resolve, 50));
      }
      
      // Final memory capture
      captureMemory();
      
      // Verify results
      expect(results).to.have.lengthOf(totalAccounts);
      
      // Analyze memory usage
      const initialMemory = memorySnapshots[0];
      const peakMemory = memorySnapshots.reduce((peak, current) => 
        current.heapUsed > peak.heapUsed ? current : peak
      );
      
      const memoryGrowth = (peakMemory.heapUsed - initialMemory.heapUsed) / 1024 / 1024; // MB
      
      // Memory growth should be reasonable (less than 100MB for 100 accounts)
      expect(memoryGrowth).to.be.below(100);
      
      // Verify no memory leak pattern (final memory should be close to initial)
      const finalMemory = memorySnapshots[memorySnapshots.length - 1];
      const finalGrowth = (finalMemory.heapUsed - initialMemory.heapUsed) / 1024 / 1024; // MB
      
      // Final memory usage should be reasonable (less than 50MB growth)
      expect(finalGrowth).to.be.below(50);
    });
  });
});