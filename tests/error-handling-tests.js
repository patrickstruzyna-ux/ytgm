const { describe, it, beforeEach, afterEach } = require('mocha');
const { expect } = require('chai');
const sinon = require('sinon');

// Mock the ErrorHandler class for testing
class MockErrorHandler {
  constructor() {
    this.errorCounts = new Map();
    this.errorPatterns = {
      'google': {
        maxRetries: 3,
        backoffMultiplier: 3,
        recoveryAction: 'switchMethod'
      },
      'browser': {
        maxRetries: 5,
        backoffMultiplier: 1.5,
        recoveryAction: 'restartBrowser'
      },
      'network': {
        maxRetries: 4,
        backoffMultiplier: 2,
        recoveryAction: 'waitAndRetry'
      }
    };
    this.recoveryActions = {
      switchMethod: sinon.stub().resolves({ success: true, message: 'Method switched' }),
      restartBrowser: sinon.stub().resolves({ success: true, message: 'Browser restarted' }),
      waitAndRetry: sinon.stub().resolves({ success: true, message: 'Waited before retry' })
    };
    this.logger = {
      warn: sinon.stub(),
      info: sinon.stub(),
      error: sinon.stub(),
      debug: sinon.stub()
    };
  }

  async handleError(error, context = {}) {
    const errorInfo = this.analyzeError(error);
    const errorKey = `${errorInfo.category}_${Date.now()}`;
    
    // Track error occurrence
    this.trackError(errorInfo.category, errorKey, error);
    
    // Get retry strategy for this error type
    const strategy = this.errorPatterns[errorInfo.category] || {
      maxRetries: 3,
      backoffMultiplier: 2,
      recoveryAction: 'waitAndRetry'
    };
    
    // Apply context-aware adjustments to retry strategy
    const adjustedStrategy = this.adjustStrategyForContext(strategy, context, errorInfo);
    
    // Check if we should retry based on strategy
    const shouldRetry = this.shouldRetryError(errorInfo, context, adjustedStrategy);
    
    if (shouldRetry) {
      const retryCount = (context.retryCount || 0) + 1;
      
      // Calculate backoff delay
      const backoffDelay = this.calculateBackoffDelay(
        retryCount, 
        adjustedStrategy.backoffMultiplier,
        errorInfo
      );
      
      // Execute recovery action if specified
      let recoveryResult = null;
      if (adjustedStrategy.recoveryAction && this.recoveryActions[adjustedStrategy.recoveryAction]) {
        try {
          recoveryResult = await this.recoveryActions[adjustedStrategy.recoveryAction](context);
          this.logger.info(`Recovery action ${adjustedStrategy.recoveryAction} completed: ${recoveryResult?.message || 'success'}`);
        } catch (recoveryError) {
          this.logger.error(`Recovery action ${adjustedStrategy.recoveryAction} failed: ${recoveryError.message}`);
        }
      }
      
      return {
        shouldRetry: true,
        retryCount: retryCount,
        delay: backoffDelay,
        category: errorInfo.category,
        recoveryResult: recoveryResult,
        strategy: adjustedStrategy
      };
    }
    
    return {
      shouldRetry: false,
      category: errorInfo.category,
      error: error.message
    };
  }

  analyzeError(error) {
    const message = error.message.toLowerCase();
    
    // Match error to category based on patterns
    for (const [category, patternData] of Object.entries(this.errorPatterns)) {
      for (const pattern of patternData.patterns || []) {
        if (pattern.test && pattern.test(message)) {
          return { category, severity: patternData.severity };
        }
      }
    }
    
    // Default categorization based on keywords
    if (message.includes('captcha') || message.includes('unusual activity')) {
      return { category: 'google', severity: 'high' };
    } else if (message.includes('browser') || message.includes('page')) {
      return { category: 'browser', severity: 'medium' };
    } else if (message.includes('network') || message.includes('timeout')) {
      return { category: 'network', severity: 'medium' };
    }
    
    // Default to network errors
    return { category: 'network', severity: 'medium' };
  }

  trackError(category, key, error) {
    const count = this.errorCounts.get(category) || 0;
    this.errorCounts.set(category, count + 1);
    this.logger.debug(`Error tracked: ${category} (${count + 1} occurrences)`);
  }

  // Adjust retry strategy based on context
  adjustStrategyForContext(baseStrategy, context, errorInfo) {
    const adjustedStrategy = { ...baseStrategy };
    
    // Adjust based on profile performance history
    if (context.profile && context.profile.performance) {
      const profileHealth = this.calculateProfileHealth(context.profile);
      
      // Reduce retries for unhealthy profiles
      if (profileHealth < 0.4) {
        adjustedStrategy.maxRetries = Math.max(1, Math.floor(adjustedStrategy.maxRetries * 0.5));
        adjustedStrategy.backoffMultiplier *= 1.5; // Longer waits for problematic profiles
      }
      // Increase retries for healthy profiles
      else if (profileHealth > 0.8) {
        adjustedStrategy.maxRetries = Math.min(10, Math.ceil(adjustedStrategy.maxRetries * 1.5));
      }
    }
    
    // Adjust based on bypass method success history
    if (context.currentMethod && context.profile?.performance?.successRates?.[context.currentMethod]) {
      const methodRates = context.profile.performance.successRates[context.currentMethod];
      const successRate = methodRates.success / methodRates.total;
      
      // Reduce retries for methods with poor success rates
      if (successRate < 0.2) {
        adjustedStrategy.maxRetries = Math.max(1, Math.floor(adjustedStrategy.maxRetries * 0.7));
      }
      // Increase retries for methods with good success rates
      else if (successRate > 0.7) {
        adjustedStrategy.maxRetries = Math.min(10, Math.ceil(adjustedStrategy.maxRetries * 1.2));
      }
    }
    
    // Adjust based on recent error patterns
    if (this.errorCounts.get(errorInfo.category) > 5) {
      // If we're seeing many of the same errors, be more aggressive with recovery
      adjustedStrategy.recoveryAction = this.getAggressiveRecoveryAction(errorInfo.category);
    }
    
    return adjustedStrategy;
  }

  // Calculate profile health for error handling context
  calculateProfileHealth(profile) {
    if (!profile.performance) return 0.5;
    
    let score = 0;
    let weightSum = 0;
    
    // Success rate component (weight: 0.7)
    const totalAttempts = Object.values(profile.performance.successRates || {})
      .reduce((sum, rates) => sum + rates.total, 0);
    
    if (totalAttempts > 0) {
      const totalSuccesses = Object.values(profile.performance.successRates || {})
        .reduce((sum, rates) => sum + rates.success, 0);
      
      const successRate = totalSuccesses / totalAttempts;
      score += successRate * 0.7;
      weightSum += 0.7;
    }
    
    // Error pattern component (weight: 0.3)
    const errorCount = Object.values(profile.performance.errorPatterns || {})
      .reduce((sum, count) => sum + count, 0);
    
    if (errorCount > 0) {
      // Lower score for profiles with many errors
      const errorPenalty = Math.min(1, errorCount / 50); // Cap at 50 errors
      score += (1 - errorPenalty) * 0.3;
      weightSum += 0.3;
    } else if (totalAttempts > 0) {
      // Bonus for profiles with no errors
      score += 0.3;
      weightSum += 0.3;
    }
    
    return weightSum > 0 ? score / weightSum : 0.5;
  }

  // Get more aggressive recovery action based on error category
  getAggressiveRecoveryAction(category) {
    const aggressiveActions = {
      'google': 'switchMethod',
      'browser': 'restartBrowser',
      'network': 'waitAndRetry'
    };
    
    return aggressiveActions[category] || 'waitAndRetry';
  }

  shouldRetryError(errorInfo, context, strategy) {
    const retryCount = context.retryCount || 0;
    return retryCount < strategy.maxRetries;
  }

  calculateBackoffDelay(retryCount, multiplier, errorInfo) {
    // Exponential backoff with jitter
    const baseDelay = 1000; // 1 second
    const exponentialDelay = baseDelay * Math.pow(multiplier, retryCount);
    
    // Add jitter (±25%)
    const jitter = 0.25 * exponentialDelay * (Math.random() * 2 - 1);
    
    // Apply severity multiplier
    const severityMultiplier = errorInfo.severity === 'high' ? 2 : 
                              errorInfo.severity === 'medium' ? 1.5 : 1;
    
    return Math.max(1000, exponentialDelay + jitter) * severityMultiplier;
  }

  getErrorStatistics() {
    const stats = {};
    for (const [category, count] of this.errorCounts) {
      stats[category] = count;
    }
    return stats;
  }
}

describe('Error Handling Improvements', function() {
  let errorHandler;

  beforeEach(function() {
    errorHandler = new MockErrorHandler();
  });

  afterEach(function() {
    sinon.restore();
  });

  describe('handleError', function() {
    it('should handle Google-related errors with appropriate strategy', async function() {
      const error = new Error('Captcha required for unusual activity');
      const context = { retryCount: 0 };

      const result = await errorHandler.handleError(error, context);

      expect(result.shouldRetry).to.be.true;
      expect(result.category).to.equal('google');
      expect(result.strategy.recoveryAction).to.equal('switchMethod');
    });

    it('should handle browser errors with appropriate strategy', async function() {
      const error = new Error('Browser crashed during page navigation');
      const context = { retryCount: 0 };

      const result = await errorHandler.handleError(error, context);

      expect(result.shouldRetry).to.be.true;
      expect(result.category).to.equal('browser');
      expect(result.strategy.recoveryAction).to.equal('restartBrowser');
    });

    it('should handle network errors with appropriate strategy', async function() {
      const error = new Error('Network timeout while loading page');
      const context = { retryCount: 0 };

      const result = await errorHandler.handleError(error, context);

      expect(result.shouldRetry).to.be.true;
      expect(result.category).to.equal('network');
      expect(result.strategy.recoveryAction).to.equal('waitAndRetry');
    });

    it('should respect max retry limits', async function() {
      const error = new Error('Network timeout while loading page');
      const context = { retryCount: 4 }; // Exceeds default maxRetries of 4 for network

      const result = await errorHandler.handleError(error, context);

      expect(result.shouldRetry).to.be.false;
    });
  });

  describe('adjustStrategyForContext', function() {
    it('should reduce retries for unhealthy profiles', function() {
      const baseStrategy = { maxRetries: 5, backoffMultiplier: 2 };
      const context = {
        profile: {
          performance: {
            successRates: {},
            errorPatterns: { network: 10 } // Many errors
          }
        }
      };
      const errorInfo = { category: 'network' };

      const adjustedStrategy = errorHandler.adjustStrategyForContext(baseStrategy, context, errorInfo);

      expect(adjustedStrategy.maxRetries).to.be.lessThan(baseStrategy.maxRetries);
      expect(adjustedStrategy.backoffMultiplier).to.be.greaterThan(baseStrategy.backoffMultiplier);
    });

    it('should increase retries for healthy profiles', function() {
      const baseStrategy = { maxRetries: 3, backoffMultiplier: 2 };
      const context = {
        profile: {
          performance: {
            successRates: {
              'test_method': { success: 9, total: 10 } // 90% success rate
            },
            errorPatterns: {}
          }
        },
        currentMethod: 'test_method'
      };
      const errorInfo = { category: 'network' };

      const adjustedStrategy = errorHandler.adjustStrategyForContext(baseStrategy, context, errorInfo);

      expect(adjustedStrategy.maxRetries).to.be.greaterThan(baseStrategy.maxRetries);
    });
  });

  describe('calculateBackoffDelay', function() {
    it('should calculate exponential backoff with jitter', function() {
      const retryCount = 2;
      const multiplier = 2;
      const errorInfo = { severity: 'medium' };

      const delay1 = errorHandler.calculateBackoffDelay(retryCount, multiplier, errorInfo);
      const delay2 = errorHandler.calculateBackoffDelay(retryCount, multiplier, errorInfo);

      // Delays should be different due to jitter
      expect(delay1).to.not.equal(delay2);
      
      // But both should be reasonable values
      expect(delay1).to.be.at.least(1000);
      expect(delay2).to.be.at.least(1000);
    });

    it('should apply severity multipliers', function() {
      const retryCount = 1;
      const multiplier = 2;
      const lowSeverity = { severity: 'low' };
      const highSeverity = { severity: 'high' };

      const lowDelay = errorHandler.calculateBackoffDelay(retryCount, multiplier, lowSeverity);
      const highDelay = errorHandler.calculateBackoffDelay(retryCount, multiplier, highSeverity);

      // High severity should result in longer delays
      expect(highDelay).to.be.greaterThan(lowDelay);
    });
  });

  describe('getErrorStatistics', function() {
    it('should return error statistics', function() {
      // Simulate some errors being tracked
      errorHandler.trackError('network', 'network_1', new Error('timeout'));
      errorHandler.trackError('network', 'network_2', new Error('timeout'));
      errorHandler.trackError('google', 'google_1', new Error('captcha'));

      const stats = errorHandler.getErrorStatistics();

      expect(stats.network).to.equal(2);
      expect(stats.google).to.equal(1);
    });
  });
});