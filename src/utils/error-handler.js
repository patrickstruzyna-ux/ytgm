const EventEmitter = require('events');

class ErrorHandler extends EventEmitter {
  constructor(config, logger) {
    super();
    this.config = config;
    this.logger = logger;
    this.errorCounts = new Map();
    this.retryStrategies = new Map();
    this.circuitBreakers = new Map();
    this.errorPatterns = this.initializeErrorPatterns();
    this.recoveryActions = this.initializeRecoveryActions();
  }

  initializeErrorPatterns() {
    return {
      // VPN related errors
      vpn: {
        patterns: [
          /vpn.*not.*connected/i,
          /nordvpn.*error/i,
          /connection.*timeout/i,
          /ip.*validation.*failed/i,
          /server.*unavailable/i
        ],
        severity: 'high',
        maxRetries: 3,
        backoffMultiplier: 2,
        recoveryAction: 'resetVPN'
      },

      // Browser/Puppeteer errors
      browser: {
        patterns: [
          /browser.*crashed/i,
          /page.*crashed/i,
          /navigation.*timeout/i,
          /target.*closed/i,
          /protocol.*error/i,
          /websocket.*connection/i
        ],
        severity: 'medium',
        maxRetries: 5,
        backoffMultiplier: 1.5,
        recoveryAction: 'restartBrowser'
      },

      // Gmail/Google service errors
      google: {
        patterns: [
          /phone.*verification.*required/i,
          /captcha.*required/i,
          /unusual.*activity/i,
          /account.*suspended/i,
          /rate.*limit/i,
          /service.*unavailable/i
        ],
        severity: 'high',
        maxRetries: 3,
        backoffMultiplier: 3,
        recoveryAction: 'switchMethod'
      },

      // Network errors
      network: {
        patterns: [
          /network.*error/i,
          /dns.*resolution/i,
          /connection.*refused/i,
          /timeout.*error/i,
          /fetch.*failed/i
        ],
        severity: 'medium',
        maxRetries: 4,
        backoffMultiplier: 2,
        recoveryAction: 'waitAndRetry'
      },

      // Phone bypass failures
      phoneBypass: {
        patterns: [
          /phone.*required/i,
          /verification.*failed/i,
          /bypass.*failed/i,
          /alternative.*methods.*exhausted/i
        ],
        severity: 'high',
        maxRetries: 2,
        backoffMultiplier: 5,
        recoveryAction: 'extendProfileAging'
      },

      // System resource errors
      system: {
        patterns: [
          /out.*of.*memory/i,
          /disk.*space/i,
          /permission.*denied/i,
          /file.*not.*found/i,
          /enospc/i
        ],
        severity: 'critical',
        maxRetries: 1,
        backoffMultiplier: 1,
        recoveryAction: 'systemCleanup'
      }
    };
  }

  initializeRecoveryActions() {
    return {
      resetVPN: async (context) => {
        this.logger.warn('Executing VPN reset recovery action');
        try {
          if (context.vpnManager) {
            await context.vpnManager.resetConnection();
            await this.delay(10000); // Wait 10 seconds after reset
          }
          return { success: true, message: 'VPN reset completed' };
        } catch (error) {
          return { success: false, message: `VPN reset failed: ${error.message}` };
        }
      },

      restartBrowser: async (context) => {
        this.logger.warn('Executing browser restart recovery action');
        try {
          if (context.browser) {
            await context.browser.close();
            await this.delay(5000); // Wait 5 seconds
            // Browser will be recreated by the calling code
          }
          return { success: true, message: 'Browser restart completed' };
        } catch (error) {
          return { success: false, message: `Browser restart failed: ${error.message}` };
        }
      },

      switchMethod: async (context) => {
        this.logger.warn('Executing method switch recovery action');
        try {
          // Force rotation to next bypass method
          if (context.currentMethod) {
            context.skipMethods = context.skipMethods || [];
            context.skipMethods.push(context.currentMethod);
          }
          await this.delay(30000); // Wait 30 seconds before trying new method
          return { success: true, message: 'Method switch completed' };
        } catch (error) {
          return { success: false, message: `Method switch failed: ${error.message}` };
        }
      },

      waitAndRetry: async (context) => {
        this.logger.warn('Executing wait and retry recovery action');
        const waitTime = (context.retryCount || 1) * 15000; // Incremental wait
        await this.delay(waitTime);
        return { success: true, message: `Waited ${waitTime}ms before retry` };
      },

      extendProfileAging: async (context) => {
        this.logger.warn('Executing profile aging extension recovery action');
        try {
          // Mark current profile for extended aging
          if (context.profile) {
            context.profile.needsExtendedAging = true;
            context.profile.agingExtensionTime = Date.now();
          }
          await this.delay(60000); // Wait 1 minute
          return { success: true, message: 'Profile aging extension scheduled' };
        } catch (error) {
          return { success: false, message: `Profile aging extension failed: ${error.message}` };
        }
      },

      systemCleanup: async (context) => {
        this.logger.warn('Executing system cleanup recovery action');
        try {
          // Cleanup temporary files and free memory
          if (global.gc) {
            global.gc();
          }
          
          // Clear temporary data
          if (context.tempData) {
            context.tempData.clear();
          }
          
          return { success: true, message: 'System cleanup completed' };
        } catch (error) {
          return { success: false, message: `System cleanup failed: ${error.message}` };
        }
      }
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
      'vpn': 'resetVPN',
      'phoneBypass': 'extendProfileAging',
      'network': 'waitAndRetry'
    };
    
    return aggressiveActions[category] || 'waitAndRetry';
  }

  analyzeError(error) {
    const errorMessage = error.message || error.toString();
    
    // Check against known patterns
    for (const [category, config] of Object.entries(this.errorPatterns)) {
      if (config.patterns.some(pattern => pattern.test(errorMessage))) {
        return {
          category: category,
          message: errorMessage,
          severity: config.severity,
          maxRetries: config.maxRetries,
          backoffMultiplier: config.backoffMultiplier,
          recoveryAction: config.recoveryAction,
          timestamp: Date.now()
        };
      }
    }

    // Default categorization for unknown errors
    return {
      category: 'unknown',
      message: errorMessage,
      severity: 'medium',
      maxRetries: 3,
      backoffMultiplier: 2,
      recoveryAction: 'waitAndRetry',
      timestamp: Date.now()
    };
  }

  shouldRetry(errorInfo, context) {
    const retryCount = context.retryCount || 0;
    
    // Check max retries for this error type
    if (retryCount >= errorInfo.maxRetries) {
      return false;
    }
    
    // Check global max retries
    if (retryCount >= this.config.maxRetries) {
      return false;
    }
    
    // Check if error is critical
    if (errorInfo.severity === 'critical') {
      return retryCount < 1;
    }
    
    return true;
  }

  async executeRecoveryAction(errorInfo, context) {
    const actionName = errorInfo.recoveryAction;
    const action = this.recoveryActions[actionName];
    
    if (!action) {
      this.logger.warn(`No recovery action found for: ${actionName}`);
      return { success: false, message: 'No recovery action available' };
    }
    
    try {
      this.logger.info(`Executing recovery action: ${actionName}`);
      const result = await action(context);
      this.logger.info(`Recovery action ${actionName} result:`, result);
      return result;
    } catch (error) {
      this.logger.error(`Recovery action ${actionName} failed:`, error);
      return { success: false, message: error.message };
    }
  }

  calculateBackoffDelay(errorInfo, retryCount) {
    const baseDelay = 5000; // 5 seconds base
    const multiplier = errorInfo.backoffMultiplier;
    const jitter = Math.random() * 1000; // Add randomness
    
    return Math.min(
      baseDelay * Math.pow(multiplier, retryCount) + jitter,
      300000 // Max 5 minutes
    );
  }

  trackErrorFrequency(category) {
    const now = Date.now();
    const windowSize = 300000; // 5 minutes
    
    if (!this.errorCounts.has(category)) {
      this.errorCounts.set(category, []);
    }
    
    const errors = this.errorCounts.get(category);
    errors.push(now);
    
    // Remove errors outside the window
    const filtered = errors.filter(timestamp => now - timestamp < windowSize);
    this.errorCounts.set(category, filtered);
    
    // Check if we should trip the circuit breaker
    if (filtered.length >= 10) { // 10 errors in 5 minutes
      this.openCircuitBreaker(category);
    }
  }

  openCircuitBreaker(category) {
    const timeoutDuration = 600000; // 10 minutes
    const openUntil = Date.now() + timeoutDuration;
    
    this.circuitBreakers.set(category, openUntil);
    this.logger.warn(`Circuit breaker opened for ${category} errors until ${new Date(openUntil)}`);
    
    // Auto-close after timeout
    setTimeout(() => {
      this.closeCircuitBreaker(category);
    }, timeoutDuration);
  }

  closeCircuitBreaker(category) {
    this.circuitBreakers.delete(category);
    this.logger.info(`Circuit breaker closed for ${category} errors`);
  }

  isCircuitBreakerOpen(category) {
    const openUntil = this.circuitBreakers.get(category);
    if (!openUntil) return false;
    
    if (Date.now() > openUntil) {
      this.closeCircuitBreaker(category);
      return false;
    }
    
    return true;
  }

  sanitizeContext(context) {
    // Remove sensitive data from context for logging
    const sanitized = { ...context };
    delete sanitized.password;
    delete sanitized.credentials;
    delete sanitized.apiKeys;
    return sanitized;
  }

  async delay(ms) {
    return new Promise(resolve => setTimeout(resolve, ms));
  }

  // Monitoring and statistics
  getErrorStatistics() {
    const stats = {
      totalErrors: 0,
      errorsByCategory: {},
      circuitBreakersOpen: [],
      errorFrequency: {}
    };
    
    // Count errors by category
    for (const [category, errors] of this.errorCounts.entries()) {
      stats.errorsByCategory[category] = errors.length;
      stats.totalErrors += errors.length;
      
      // Calculate error frequency (errors per hour)
      const now = Date.now();
      const hourAgo = now - 3600000;
      const recentErrors = errors.filter(timestamp => timestamp > hourAgo);
      stats.errorFrequency[category] = recentErrors.length;
    }
    
    // List open circuit breakers
    for (const [category, openUntil] of this.circuitBreakers.entries()) {
      if (Date.now() < openUntil) {
        stats.circuitBreakersOpen.push({
          category: category,
          openUntil: new Date(openUntil),
          timeRemaining: openUntil - Date.now()
        });
      }
    }
    
    return stats;
  }

  resetErrorCounts() {
    this.errorCounts.clear();
    this.circuitBreakers.clear();
    this.logger.info('Error counts and circuit breakers reset');
  }

  // Graceful degradation
  async executeWithFallback(primaryAction, fallbackAction, context = {}) {
    try {
      return await primaryAction();
    } catch (error) {
      this.logger.warn('Primary action failed, attempting fallback', { error: error.message });
      
      try {
        const handleResult = await this.handleError(error, context);
        if (handleResult.shouldRetry) {
          return await primaryAction(); // Retry primary
        }
      } catch (retryError) {
        this.logger.warn('Retry failed, executing fallback action');
      }
      
      return await fallbackAction();
    }
  }

  cleanup() {
    this.errorCounts.clear();
    this.circuitBreakers.clear();
    this.removeAllListeners();
    this.logger.info('Error handler cleanup completed');
  }
}

module.exports = ErrorHandler;