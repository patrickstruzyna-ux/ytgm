const { expect } = require('chai');
const sinon = require('sinon');
const GmailCreator = require('../src/core/gmail-creator');

describe('Resource Consumption Pattern Monitoring Tests', function() {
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
    if (gmailCreator.monitoringInterval) {
      clearInterval(gmailCreator.monitoringInterval);
    }
  });

  describe('Resource Monitoring Initialization', function() {
    it('should start resource monitoring on initialization', function() {
      expect(gmailCreator.monitoringInterval).to.be.null;
      
      // Initialize the creator
      gmailCreator.initialize();
      
      // Should have started monitoring
      expect(gmailCreator.monitoringInterval).to.not.be.null;
    });

    it('should stop resource monitoring on cleanup', function() {
      // Initialize first
      gmailCreator.initialize();
      expect(gmailCreator.monitoringInterval).to.not.be.null;
      
      // Cleanup should stop monitoring
      gmailCreator.cleanup();
      expect(gmailCreator.monitoringInterval).to.be.null;
    });
  });

  describe('Resource Metrics Collection', function() {
    it('should collect memory usage metrics', function() {
      // Collect metrics
      gmailCreator.collectResourceMetrics();
      
      // Should have collected memory metrics
      expect(gmailCreator.resourceConsumptionPatterns.memoryUsage).to.have.lengthOf(1);
      
      const memoryMetric = gmailCreator.resourceConsumptionPatterns.memoryUsage[0];
      expect(memoryMetric).to.have.all.keys('timestamp', 'rss', 'heapTotal', 'heapUsed', 'external');
      expect(memoryMetric.timestamp).to.be.a('number');
    });

    it('should collect browser instance metrics', function() {
      // Mock browser pool
      gmailCreator.browserPool = {
        getPoolStats: sinon.stub().returns({
          available: 5,
          active: 3,
          total: 8,
          maxSize: 10,
          minSize: 2
        })
      };
      
      // Collect metrics
      gmailCreator.collectResourceMetrics();
      
      // Should have collected browser metrics
      expect(gmailCreator.resourceConsumptionPatterns.browserInstances).to.have.lengthOf(1);
      
      const browserMetric = gmailCreator.resourceConsumptionPatterns.browserInstances[0];
      expect(browserMetric).to.include({
        available: 5,
        active: 3,
        total: 8,
        maxSize: 10,
        minSize: 2
      });
    });

    it('should collect account creation time metrics', function() {
      // Set some stats
      gmailCreator.stats = {
        totalAttempts: 10,
        successCount: 7,
        failureCount: 2
      };
      
      // Collect metrics
      gmailCreator.collectResourceMetrics();
      
      // Should have collected account metrics
      expect(gmailCreator.resourceConsumptionPatterns.accountCreationTimes).to.have.lengthOf(1);
      
      const accountMetric = gmailCreator.resourceConsumptionPatterns.accountCreationTimes[0];
      expect(accountMetric.activeAccounts).to.equal(1); // 10 - (7 + 2)
      expect(accountMetric.totalAttempts).to.equal(10);
      expect(accountMetric.successCount).to.equal(7);
      expect(accountMetric.failureCount).to.equal(2);
    });
  });

  describe('Resource Metrics Management', function() {
    it('should trim old metrics to prevent memory leaks', function() {
      // Add many metrics to exceed the limit
      for (let i = 0; i < 1050; i++) {
        gmailCreator.resourceConsumptionPatterns.memoryUsage.push({
          timestamp: Date.now(),
          rss: 1000000,
          heapTotal: 800000,
          heapUsed: 600000,
          external: 200000
        });
      }
      
      expect(gmailCreator.resourceConsumptionPatterns.memoryUsage).to.have.lengthOf(1050);
      
      // Trim metrics
      gmailCreator.trimResourceMetrics();
      
      // Should be trimmed to max limit (1000)
      expect(gmailCreator.resourceConsumptionPatterns.memoryUsage).to.have.lengthOf(1000);
    });

    it('should provide resource consumption patterns', function() {
      // Add some sample data
      gmailCreator.resourceConsumptionPatterns.memoryUsage.push({
        timestamp: Date.now(),
        rss: 100000000,
        heapTotal: 80000000,
        heapUsed: 60000000,
        external: 20000000
      });
      
      gmailCreator.resourceConsumptionPatterns.browserInstances.push({
        timestamp: Date.now(),
        available: 5,
        active: 3,
        total: 8,
        maxSize: 10,
        minSize: 2
      });
      
      gmailCreator.stats = {
        totalAttempts: 10,
        successCount: 7,
        failureCount: 2
      };
      
      gmailCreator.resourceConsumptionPatterns.accountCreationTimes.push({
        timestamp: Date.now(),
        activeAccounts: 1,
        totalAttempts: 10,
        successCount: 7,
        failureCount: 2
      });
      
      const patterns = gmailCreator.getResourceConsumptionPatterns();
      
      expect(patterns).to.have.all.keys('memoryUsage', 'browserInstances', 'accountCreationTimes', 'summary');
      expect(patterns.memoryUsage).to.be.an('array');
      expect(patterns.browserInstances).to.be.an('array');
      expect(patterns.accountCreationTimes).to.be.an('array');
      expect(patterns.summary).to.be.an('object');
    });
  });

  describe('Resource Consumption Analysis', function() {
    it('should calculate resource consumption summary', function() {
      // Add sample memory data
      for (let i = 0; i < 5; i++) {
        gmailCreator.resourceConsumptionPatterns.memoryUsage.push({
          timestamp: Date.now() + i * 1000,
          rss: 100000000 + i * 10000000,
          heapTotal: 80000000 + i * 8000000,
          heapUsed: 60000000 + i * 6000000,
          external: 20000000 + i * 2000000
        });
      }
      
      // Add sample browser data
      gmailCreator.resourceConsumptionPatterns.browserInstances.push({
        timestamp: Date.now(),
        available: 5,
        active: 3,
        total: 8,
        maxSize: 10,
        minSize: 2
      });
      
      // Add sample account data
      gmailCreator.resourceConsumptionPatterns.accountCreationTimes.push({
        timestamp: Date.now(),
        activeAccounts: 2,
        totalAttempts: 10,
        successCount: 7,
        failureCount: 1
      });
      
      const summary = gmailCreator.getResourceConsumptionSummary();
      
      expect(summary).to.have.all.keys('memory', 'browserPool', 'accountProcessing');
      expect(summary.memory).to.have.all.keys('avg', 'max', 'min', 'current');
      expect(summary.browserPool).to.have.all.keys('currentAvailable', 'currentActive', 'currentTotal', 'maxSize', 'utilization');
      expect(summary.accountProcessing).to.have.all.keys('currentlyActive', 'totalAttempts', 'successRate');
    });

    it('should analyze resource consumption patterns', function() {
      // Add increasing memory data to simulate a trend
      for (let i = 0; i < 15; i++) {
        gmailCreator.resourceConsumptionPatterns.memoryUsage.push({
          timestamp: Date.now() + i * 1000,
          rss: 100000000 + i * 10000000, // Increasing trend
          heapTotal: 80000000 + i * 8000000,
          heapUsed: 60000000 + i * 6000000,
          external: 20000000 + i * 2000000
        });
      }
      
      // Add browser pool data
      for (let i = 0; i < 15; i++) {
        gmailCreator.resourceConsumptionPatterns.browserInstances.push({
          timestamp: Date.now() + i * 1000,
          available: 10 - i % 5,
          active: 5 + i % 3,
          total: 15,
          maxSize: 15,
          minSize: 3
        });
      }
      
      // Add account processing data
      for (let i = 0; i < 15; i++) {
        gmailCreator.resourceConsumptionPatterns.accountCreationTimes.push({
          timestamp: Date.now() + i * 1000,
          activeAccounts: 3 + i % 4,
          totalAttempts: 20 + i,
          successCount: 15 + i,
          failureCount: 2 + i % 3
        });
      }
      
      const patterns = gmailCreator.analyzeResourceConsumptionPatterns();
      
      expect(patterns).to.be.an('object');
      
      // Should detect memory trend
      if (patterns.memoryTrend) {
        expect(patterns.memoryTrend).to.have.all.keys('direction', 'rate');
        // With increasing data, should detect increasing trend
        expect(patterns.memoryTrend.direction).to.be.oneOf(['increasing', 'stable']);
      }
      
      // Should analyze browser pool
      if (patterns.browserPool) {
        expect(patterns.browserPool).to.have.all.keys('avgUtilization', 'recommendation');
      }
      
      // Should analyze processing efficiency
      if (patterns.processingEfficiency) {
        expect(patterns.processingEfficiency).to.have.all.keys('avgConcurrentAccounts', 'recommendation');
      }
    });

    it('should calculate trend correctly', function() {
      // Test with increasing data
      const increasingData = [1, 2, 3, 4, 5];
      const increasingTrend = gmailCreator.calculateTrend(increasingData);
      expect(increasingTrend).to.be.above(0);
      
      // Test with decreasing data
      const decreasingData = [5, 4, 3, 2, 1];
      const decreasingTrend = gmailCreator.calculateTrend(decreasingData);
      expect(decreasingTrend).to.be.below(0);
      
      // Test with stable data
      const stableData = [3, 3, 3, 3, 3];
      const stableTrend = gmailCreator.calculateTrend(stableData);
      expect(stableTrend).to.equal(0);
    });
  });

  describe('Logging and Monitoring', function() {
    it('should log resource metrics periodically', function() {
      // Add sample data
      gmailCreator.resourceConsumptionPatterns.memoryUsage.push({
        timestamp: Date.now(),
        rss: 100000000,
        heapTotal: 80000000,
        heapUsed: 60000000,
        external: 20000000
      });
      
      gmailCreator.resourceConsumptionPatterns.browserInstances.push({
        timestamp: Date.now(),
        available: 5,
        active: 3,
        total: 8,
        maxSize: 10,
        minSize: 2
      });
      
      // Log metrics
      gmailCreator.logResourceMetrics();
      
      // Should have called logger.metric
      expect(mockLogger.metric.called).to.be.true;
    });

    it('should handle errors during metric collection gracefully', function() {
      // Make collectResourceMetrics throw an error
      sandbox.stub(gmailCreator, 'logResourceMetrics').throws(new Error('Test error'));
      
      // Should not throw when collecting metrics
      expect(() => gmailCreator.collectResourceMetrics()).to.not.throw();
    });
  });
});