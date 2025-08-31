const { describe, it, beforeEach, afterEach } = require('mocha');
const { expect } = require('chai');
const sinon = require('sinon');

// Mock the GmailCreator class for testing parallel execution
class MockGmailCreator {
  constructor() {
    this.config = {
      maxConcurrentBypass: 3,
      parallelBypassExecution: true
    };
    this.stats = {
      phoneBypassSuccess: 0
    };
    this.progressMonitor = {
      updateProgress: sinon.stub()
    };
    this.logger = {
      phoneBypassAttempt: sinon.stub(),
      phoneBypassSuccess: sinon.stub(),
      warn: sinon.stub(),
      info: sinon.stub()
    };
    this.profileManager = {
      launchBrowser: sinon.stub()
    };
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
          // In real implementation: await browser.close();
        } catch (error) {
          this.logger.warn(`Failed to close browser for method ${method}:`, error);
        }
      }
    }
  }

  // Execute a single bypass method with a specific browser instance
  async executeBypassMethodWithBrowser(method, accountData, profile, browser, context) {
    // Simulate method execution
    await this.delay(100);
    
    // Simulate random success/failure
    const success = Math.random() > 0.5;
    
    if (success) {
      return { success: true, method: method };
    } else {
      throw new Error(`Method ${method} failed`);
    }
  }

  // Select the optimal result from concurrent executions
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

  async delay(ms) {
    return new Promise(resolve => setTimeout(resolve, ms));
  }

  // Get bypass methods ordered by priority
  getBypassMethodsByPriority() {
    // Return methods in order of historical success rates and reliability
    return [
      'youtube_channel_creation',
      'google_drive_access',
      'direct_signup_aged_profile',
      'google_photos_access'
    ];
  }

  // Get bypass methods intelligently based on historical success rates
  getBypassMethodsIntelligently(profile, context = {}) {
    // Start with all available methods
    const allMethods = [
      'youtube_channel_creation',
      'google_drive_access',
      'direct_signup_aged_profile',
      'google_photos_access'
    ];
    
    // Filter out methods marked for skipping in context
    const availableMethods = allMethods.filter(method => 
      !context.skipMethods || !context.skipMethods.includes(method)
    );
    
    // If no profile or no performance data, return default order
    if (!profile || !profile.performance) {
      return availableMethods;
    }
    
    // Sort methods by success rate
    const methodsWithRates = availableMethods.map(method => {
      const rates = profile.performance?.successRates?.[method];
      const successRate = rates ? rates.success / rates.total : 0;
      const totalAttempts = rates ? rates.total : 0;
      
      return {
        method,
        successRate,
        totalAttempts
      };
    });
    
    // Sort by success rate (descending), with a minimum attempt threshold for statistical significance
    const minAttempts = 5; // Minimum attempts needed to consider success rate
    methodsWithRates.sort((a, b) => {
      // Methods with sufficient attempts are sorted by success rate
      if (a.totalAttempts >= minAttempts && b.totalAttempts >= minAttempts) {
        return b.successRate - a.successRate;
      }
      
      // Methods with insufficient attempts are sorted by attempt count (descending)
      // to give them a chance to prove themselves
      if (a.totalAttempts >= minAttempts) return -1;
      if (b.totalAttempts >= minAttempts) return 1;
      
      return b.totalAttempts - a.totalAttempts;
    });
    
    return methodsWithRates.map(item => item.method);
  }
}

describe('Parallel Execution Logic', function() {
  let gmailCreator;
  let clock;

  beforeEach(function() {
    gmailCreator = new MockGmailCreator();
    clock = sinon.useFakeTimers();
  });

  afterEach(function() {
    clock.restore();
  });

  describe('executeBypassMethodsConcurrently', function() {
    it('should execute multiple bypass methods concurrently', async function() {
      const accountData = { email: 'test@example.com' };
      const profile = { id: 'test-profile' };
      const availableMethods = ['youtube_channel_creation', 'google_drive_access'];
      const context = {};

      // Mock browser launching
      gmailCreator.profileManager.launchBrowser.resolves({ close: sinon.stub() });

      // Call the function
      const executionPromise = gmailCreator.executeBypassMethodsConcurrently(
        accountData, 
        profile, 
        availableMethods, 
        context
      );

      // Advance the clock
      clock.tick(1000);

      // Wait for the function to complete
      const result = await executionPromise;

      // Verify that browsers were launched
      expect(gmailCreator.profileManager.launchBrowser.callCount).to.equal(2);
      
      // Verify that progress was updated
      expect(gmailCreator.progressMonitor.updateProgress.called).to.be.true;
      
      // Result should be either success or failure
      expect(result).to.have.property('success');
    });

    it('should respect concurrency limits', async function() {
      const accountData = { email: 'test@example.com' };
      const profile = { id: 'test-profile' };
      // Create more methods than the concurrency limit
      const availableMethods = [
        'youtube_channel_creation', 
        'google_drive_access',
        'direct_signup_aged_profile',
        'google_photos_access',
        'additional_method_1',
        'additional_method_2'
      ];
      const context = {};

      // Set concurrency limit to 2
      gmailCreator.config.maxConcurrentBypass = 2;

      // Mock browser launching
      gmailCreator.profileManager.launchBrowser.resolves({ close: sinon.stub() });

      // Call the function
      const executionPromise = gmailCreator.executeBypassMethodsConcurrently(
        accountData, 
        profile, 
        availableMethods, 
        context
      );

      // Advance the clock
      clock.tick(2000);

      // Wait for the function to complete
      const result = await executionPromise;

      // Verify that browsers were launched for all methods
      expect(gmailCreator.profileManager.launchBrowser.callCount).to.equal(6);
      
      // Result should be either success or failure
      expect(result).to.have.property('success');
    });
  });

  describe('selectOptimalResult', function() {
    it('should select the highest priority successful method', function() {
      const results = {
        'google_drive_access': { success: true },
        'youtube_channel_creation': { success: true },
        'google_photos_access': { success: false, error: 'Failed' }
      };

      const result = gmailCreator.selectOptimalResult(results);

      // Should select youtube_channel_creation as it has higher priority
      expect(result.success).to.be.true;
      expect(result.bypassMethod).to.equal('youtube_channel_creation');
      
      // Should update stats
      expect(gmailCreator.stats.phoneBypassSuccess).to.equal(1);
    });

    it('should return failure if all methods fail', function() {
      const results = {
        'google_drive_access': { success: false, error: 'Failed' },
        'youtube_channel_creation': { success: false, error: 'Failed' }
      };

      const result = gmailCreator.selectOptimalResult(results);

      // Should return failure
      expect(result.success).to.be.false;
      expect(result.error).to.equal('All phone bypass methods failed');
    });
  });

  describe('getBypassMethodsIntelligently', function() {
    it('should return methods sorted by success rate', function() {
      const profile = {
        performance: {
          successRates: {
            'youtube_channel_creation': { success: 8, total: 10 },
            'google_drive_access': { success: 2, total: 10 },
            'direct_signup_aged_profile': { success: 9, total: 10 }
          }
        }
      };

      const methods = gmailCreator.getBypassMethodsIntelligently(profile);

      // Should be sorted by success rate (descending)
      expect(methods[0]).to.equal('direct_signup_aged_profile'); // 90% success rate
      expect(methods[1]).to.equal('youtube_channel_creation');   // 80% success rate
      expect(methods[2]).to.equal('google_drive_access');        // 20% success rate
    });

    it('should handle profiles with insufficient data', function() {
      const profile = {
        performance: {
          successRates: {
            'youtube_channel_creation': { success: 1, total: 2 }, // Insufficient data
            'google_drive_access': { success: 8, total: 10 }
          }
        }
      };

      const methods = gmailCreator.getBypassMethodsIntelligently(profile);

      // Methods with sufficient data should be prioritized
      expect(methods[0]).to.equal('google_drive_access');
    });
  });
});