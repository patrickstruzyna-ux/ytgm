const BrowserProfileManager = require('../managers/profile-manager');
const BrowserInstancePool = require('../managers/browser-pool');
const AccountDataGenerator = require('../managers/account-generator');
const CSVExporter = require('../utils/csv-exporter');
const ProgressMonitor = require('../utils/progress-monitor');
const ErrorHandler = require('../utils/error-handler');

class GmailCreator {
  constructor(config, logger) {
    this.config = config.config;
    this.logger = logger;
    this.profileManager = new BrowserProfileManager(this.config, logger);
    this.browserPool = new BrowserInstancePool(this.config, logger);
    this.accountGenerator = new AccountDataGenerator(this.config, logger);
    this.csvExporter = new CSVExporter(this.config, logger);
    this.progressMonitor = new ProgressMonitor(this.config, logger);
    this.errorHandler = new ErrorHandler(this.config, logger);
    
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
    
    // Resource consumption monitoring
    this.resourceConsumptionPatterns = {
      memoryUsage: [],
      cpuUsage: [],
      networkUsage: [],
      browserInstances: [],
      accountCreationTimes: []
    };
    this.monitoringInterval = null;
  }

  async initialize() {
    this.logger.info('Initializing Gmail Creator');
    
    await this.profileManager.initialize();
    await this.browserPool.initialize();
    await this.csvExporter.initialize();
    
    // Setup progress monitoring
    this.progressMonitor.addProgressListener((progress) => {
      this.logger.batchProgress(progress.successCount, progress.targetCount, progress.percentage);
    });
    
    // Start resource monitoring
    this.startResourceMonitoring();
    
    this.logger.info('Gmail Creator initialized successfully');
  }

  // Start resource consumption monitoring
  startResourceMonitoring() {
    if (this.monitoringInterval) {
      clearInterval(this.monitoringInterval);
    }
    
    this.monitoringInterval = setInterval(() => {
      this.collectResourceMetrics();
    }, 5000); // Collect metrics every 5 seconds
  }

  // Collect resource consumption metrics
  collectResourceMetrics() {
    try {
      // Memory usage
      const memoryUsage = process.memoryUsage();
      this.resourceConsumptionPatterns.memoryUsage.push({
        timestamp: Date.now(),
        rss: memoryUsage.rss,
        heapTotal: memoryUsage.heapTotal,
        heapUsed: memoryUsage.heapUsed,
        external: memoryUsage.external
      });
      
      // Browser instances
      if (this.browserPool) {
        const poolStats = this.browserPool.getPoolStats();
        this.resourceConsumptionPatterns.browserInstances.push({
          timestamp: Date.now(),
          ...poolStats
        });
      }
      
      // Active accounts processing
      this.resourceConsumptionPatterns.accountCreationTimes.push({
        timestamp: Date.now(),
        activeAccounts: this.stats.totalAttempts - (this.stats.successCount + this.stats.failureCount),
        totalAttempts: this.stats.totalAttempts,
        successCount: this.stats.successCount,
        failureCount: this.stats.failureCount
      });
      
      // Log metrics periodically
      if (this.resourceConsumptionPatterns.memoryUsage.length % 12 === 0) { // Every minute
        this.logResourceMetrics();
      }
      
      // Trim old data to prevent memory leaks
      this.trimResourceMetrics();
      
    } catch (error) {
      this.logger.debug(`Resource monitoring error: ${error.message}`);
    }
  }

  // Log resource consumption metrics
  logResourceMetrics() {
    if (this.resourceConsumptionPatterns.memoryUsage.length > 0) {
      const latestMemory = this.resourceConsumptionPatterns.memoryUsage[
        this.resourceConsumptionPatterns.memoryUsage.length - 1
      ];
      
      const memoryMB = {
        rss: (latestMemory.rss / 1024 / 1024).toFixed(2),
        heapUsed: (latestMemory.heapUsed / 1024 / 1024).toFixed(2)
      };
      
      this.logger.metric('resourceConsumption', {
        memory: memoryMB,
        timestamp: new Date(latestMemory.timestamp).toISOString()
      });
    }
    
    if (this.resourceConsumptionPatterns.browserInstances.length > 0) {
      const latestBrowser = this.resourceConsumptionPatterns.browserInstances[
        this.resourceConsumptionPatterns.browserInstances.length - 1
      ];
      
      this.logger.metric('browserPool', {
        available: latestBrowser.available,
        active: latestBrowser.active,
        total: latestBrowser.total
      });
    }
  }

  // Trim old resource metrics to prevent memory leaks
  trimResourceMetrics() {
    const maxMetrics = 1000; // Keep only the most recent 1000 metrics
    
    if (this.resourceConsumptionPatterns.memoryUsage.length > maxMetrics) {
      this.resourceConsumptionPatterns.memoryUsage = 
        this.resourceConsumptionPatterns.memoryUsage.slice(-maxMetrics);
    }
    
    if (this.resourceConsumptionPatterns.browserInstances.length > maxMetrics) {
      this.resourceConsumptionPatterns.browserInstances = 
        this.resourceConsumptionPatterns.browserInstances.slice(-maxMetrics);
    }
    
    if (this.resourceConsumptionPatterns.accountCreationTimes.length > maxMetrics) {
      this.resourceConsumptionPatterns.accountCreationTimes = 
        this.resourceConsumptionPatterns.accountCreationTimes.slice(-maxMetrics);
    }
  }

  // Get resource consumption patterns for analysis
  getResourceConsumptionPatterns() {
    return {
      memoryUsage: this.resourceConsumptionPatterns.memoryUsage.map(entry => ({
        timestamp: new Date(entry.timestamp).toISOString(),
        rss: (entry.rss / 1024 / 1024).toFixed(2), // MB
        heapUsed: (entry.heapUsed / 1024 / 1024).toFixed(2) // MB
      })),
      browserInstances: [...this.resourceConsumptionPatterns.browserInstances],
      accountCreationTimes: [...this.resourceConsumptionPatterns.accountCreationTimes],
      summary: this.getResourceConsumptionSummary()
    };
  }

  // Get summary of resource consumption patterns
  getResourceConsumptionSummary() {
    const summary = {};
    
    // Memory usage summary
    if (this.resourceConsumptionPatterns.memoryUsage.length > 0) {
      const memoryUsages = this.resourceConsumptionPatterns.memoryUsage.map(m => m.heapUsed);
      summary.memory = {
        avg: (memoryUsages.reduce((a, b) => a + b, 0) / memoryUsages.length / 1024 / 1024).toFixed(2),
        max: (Math.max(...memoryUsages) / 1024 / 1024).toFixed(2),
        min: (Math.min(...memoryUsages) / 1024 / 1024).toFixed(2),
        current: (memoryUsages[memoryUsages.length - 1] / 1024 / 1024).toFixed(2)
      };
    }
    
    // Browser instances summary
    if (this.resourceConsumptionPatterns.browserInstances.length > 0) {
      const latest = this.resourceConsumptionPatterns.browserInstances[
        this.resourceConsumptionPatterns.browserInstances.length - 1
      ];
      summary.browserPool = {
        currentAvailable: latest.available,
        currentActive: latest.active,
        currentTotal: latest.total,
        maxSize: latest.maxSize,
        utilization: ((latest.active / latest.maxSize) * 100).toFixed(2)
      };
    }
    
    // Account creation summary
    if (this.resourceConsumptionPatterns.accountCreationTimes.length > 0) {
      const latest = this.resourceConsumptionPatterns.accountCreationTimes[
        this.resourceConsumptionPatterns.accountCreationTimes.length - 1
      ];
      summary.accountProcessing = {
        currentlyActive: latest.activeAccounts,
        totalAttempts: latest.totalAttempts,
        successRate: latest.totalAttempts > 0 ? 
          ((latest.successCount / latest.totalAttempts) * 100).toFixed(2) : '0.00'
      };
    }
    
    return summary;
  }

  // Analyze resource consumption patterns for optimization opportunities
  analyzeResourceConsumptionPatterns() {
    const patterns = {};
    
    // Analyze memory growth trend
    if (this.resourceConsumptionPatterns.memoryUsage.length > 10) {
      const recentMemory = this.resourceConsumptionPatterns.memoryUsage.slice(-10);
      const memoryValues = recentMemory.map(m => m.heapUsed);
      const trend = this.calculateTrend(memoryValues);
      
      patterns.memoryTrend = {
        direction: trend > 0 ? 'increasing' : trend < 0 ? 'decreasing' : 'stable',
        rate: Math.abs(trend).toFixed(4)
      };
      
      // Check for memory leaks
      if (trend > 0.01) { // If memory is consistently increasing
        patterns.memoryLeakWarning = 'Potential memory leak detected - memory usage is consistently increasing';
      }
    }
    
    // Analyze browser pool utilization
    if (this.resourceConsumptionPatterns.browserInstances.length > 10) {
      const recentPool = this.resourceConsumptionPatterns.browserInstances.slice(-10);
      const utilizationRates = recentPool.map(p => p.active / p.maxSize);
      const avgUtilization = utilizationRates.reduce((a, b) => a + b, 0) / utilizationRates.length;
      
      patterns.browserPool = {
        avgUtilization: (avgUtilization * 100).toFixed(2),
        recommendation: avgUtilization > 0.8 ? 
          'Consider increasing browser pool size' : 
          avgUtilization < 0.3 ? 
          'Browser pool size could be reduced' : 
          'Browser pool size is optimal'
      };
    }
    
    // Analyze account processing efficiency
    if (this.resourceConsumptionPatterns.accountCreationTimes.length > 10) {
      const recentProcessing = this.resourceConsumptionPatterns.accountCreationTimes.slice(-10);
      const activeAccounts = recentProcessing.map(p => p.activeAccounts);
      const avgActive = activeAccounts.reduce((a, b) => a + b, 0) / activeAccounts.length;
      
      patterns.processingEfficiency = {
        avgConcurrentAccounts: avgActive.toFixed(2),
        recommendation: avgActive > 5 ? 
          'High concurrent processing - monitor resource usage' : 
          'Processing load is within normal range'
      };
    }
    
    return patterns;
  }

  // Calculate trend of a data series (simple linear regression slope)
  calculateTrend(data) {
    const n = data.length;
    let sumX = 0, sumY = 0, sumXY = 0, sumXX = 0;
    
    for (let i = 0; i < n; i++) {
      sumX += i;
      sumY += data[i];
      sumXY += i * data[i];
      sumXX += i * i;
    }
    
    const slope = (n * sumXY - sumX * sumY) / (n * sumXX - sumX * sumX);
    return slope;
  }

  // Stop resource monitoring
  stopResourceMonitoring() {
    if (this.monitoringInterval) {
      clearInterval(this.monitoringInterval);
      this.monitoringInterval = null;
    }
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
      csvPath: this.config.output.csvPath,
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
    // Generate account data
    const accountData = this.accountGenerator.generateAccountData();
    
    // Get browser profile
    const profile = await this.profileManager.getAgedProfile();
    
    // Acquire browser from pool
    let browser = null;
    try {
      browser = await this.browserPool.acquire(profile);
      
      // Attempt account creation with phone bypass
      const result = await this.createAccountWithPhoneBypass(accountData, profile, context, browser);
      
      if (result.success) {
        // Add current IP (no VPN) to account data
        accountData.ipAddress = 'no-vpn';
        accountData.bypassMethod = result.bypassMethod;
        accountData.createdAt = new Date();
        
        return accountData;
      }
      
      throw new Error(result.error || 'Account creation failed');
      
    } finally {
      // Release browser back to pool
      if (browser) {
        await this.browserPool.release(browser);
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
    return await this.createAccountWithPhoneBypassFallback(accountData, profile, context);
  }

  // Execute multiple bypass methods concurrently using browser pool
  async executeBypassMethodsConcurrently(accountData, profile, availableMethods, context) {
    // Limit concurrent execution to avoid resource exhaustion
    const maxConcurrent = Math.min(availableMethods.length, this.config.maxConcurrentBypass || 3);
    
    // Acquire browser instances from pool
    const browserInstances = {};
    const results = {};
    
    try {
      // Acquire browsers for each method
      for (const method of availableMethods) {
        browserInstances[method] = await this.browserPool.acquire(profile);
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
      // Release browser instances back to pool
      for (const [method, browser] of Object.entries(browserInstances)) {
        try {
          await this.browserPool.release(browser);
        } catch (error) {
          this.logger.warn(`Failed to release browser for method ${method}:`, error);
        }
      }
    }
  }

  // Execute a single bypass method with a specific browser instance
  async executeBypassMethodWithBrowser(method, accountData, profile, browser, context) {
    const page = await browser.newPage();
    
    try {
      // Configure page for stealth
      await this.configurePage(page, profile);

      switch (method) {
        case 'youtube_channel_creation':
          return await this.createViaYouTube(page, accountData);
        case 'google_drive_access':
          return await this.createViaDrive(page, accountData);
        case 'direct_signup_aged_profile':
          return await this.createViaDirect(page, accountData);
        case 'google_photos_access':
          return await this.createViaPhotos(page, accountData);
        default:
          throw new Error(`Unknown bypass method: ${method}`);
      }
      
    } finally {
      await page.close();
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

  // Dynamically adjust anti-detection measures based on context and performance
  async adjustAntiDetectionMeasures(context, accountData, profile) {
    const adjustments = {
      typingDelay: { min: 80, max: 200 },
      navigationDelay: { min: 2000, max: 5000 },
      actionDelay: { min: 1000, max: 3000 },
      humanBehavior: true
    };
    
    // Adjust based on profile health
    if (profile && profile.performance) {
      const profileHealth = this.profileManager.calculateProfileHealth(profile);
      
      // For unhealthy profiles, increase delays to appear more human
      if (profileHealth < 0.4) {
        adjustments.typingDelay.min *= 1.5;
        adjustments.typingDelay.max *= 2;
        adjustments.navigationDelay.min *= 2;
        adjustments.navigationDelay.max *= 3;
        adjustments.actionDelay.min *= 1.5;
        adjustments.actionDelay.max *= 2;
      }
      // For healthy profiles, can be slightly faster
      else if (profileHealth > 0.8) {
        adjustments.typingDelay.min *= 0.8;
        adjustments.typingDelay.max *= 0.9;
        adjustments.navigationDelay.min *= 0.8;
        adjustments.navigationDelay.max *= 0.9;
      }
    }
    
    // Adjust based on recent error patterns
    if (context.errorHistory) {
      const recentErrors = context.errorHistory.slice(-10); // Last 10 errors
      const captchaErrors = recentErrors.filter(e => e.includes('captcha')).length;
      const rateLimitErrors = recentErrors.filter(e => e.includes('rate limit') || e.includes('too many requests')).length;
      
      // If we're seeing many captcha or rate limit errors, slow down significantly
      if (captchaErrors > 3 || rateLimitErrors > 2) {
        adjustments.typingDelay.min *= 2;
        adjustments.typingDelay.max *= 3;
        adjustments.navigationDelay.min *= 2;
        adjustments.navigationDelay.max *= 3;
        adjustments.actionDelay.min *= 2;
        adjustments.actionDelay.max *= 3;
        
        // Add more human-like behavior
        adjustments.humanBehavior = true;
      }
    }
    
    // Adjust based on time of day (Google may be more vigilant at certain times)
    const hour = new Date().getHours();
    if (hour >= 0 && hour <= 6) { // Early morning
      adjustments.typingDelay.min *= 1.2;
      adjustments.typingDelay.max *= 1.5;
    } else if (hour >= 9 && hour <= 17) { // Business hours
      adjustments.typingDelay.min *= 0.9;
      adjustments.typingDelay.max *= 1.1;
    }
    
    return adjustments;
  }

  // Implement gradual rollout for new features
  shouldUseNewFeature(featureName, rolloutPercentage = 100) {
    // Simple hash-based rollout mechanism
    const featureHash = this.simpleHash(featureName + this.config.installationId || 'default');
    const hashValue = featureHash % 100;
    
    return hashValue < rolloutPercentage;
  }

  // Simple hash function for rollout decisions
  simpleHash(str) {
    let hash = 0;
    for (let i = 0; i < str.length; i++) {
      const char = str.charCodeAt(i);
      hash = ((hash << 5) - hash) + char;
      hash = hash & hash; // Convert to 32-bit integer
    }
    return Math.abs(hash);
  }

  // Gradually enable parallel bypass execution based on rollout settings
  shouldUseParallelBypassExecution() {
    // Check if parallel execution is enabled in config
    if (!this.config.parallelBypassExecution) {
      return false;
    }
    
    // Apply gradual rollout if specified
    const rolloutPercentage = this.config.parallelBypassRolloutPercentage || 100;
    return this.shouldUseNewFeature('parallelBypassExecution', rolloutPercentage);
  }

  async executeBypassMethod(method, accountData, profile) {
    const page = await this.currentBrowser.newPage();
    
    try {
      // Configure page for stealth
      await this.configurePage(page, profile);

      switch (method) {
        case 'youtube_channel_creation':
          return await this.createViaYouTube(page, accountData);
        case 'google_drive_access':
          return await this.createViaDrive(page, accountData);
        case 'direct_signup_aged_profile':
          return await this.createViaDirect(page, accountData);
        case 'google_photos_access':
          return await this.createViaPhotos(page, accountData);
        default:
          throw new Error(`Unknown bypass method: ${method}`);
      }
      
    } finally {
      await page.close();
    }
  }

  async createViaYouTube(page, accountData) {
    try {
      // Navigate to YouTube
      await page.goto('https://www.youtube.com', { waitUntil: 'networkidle2' });
      await this.humanDelay();

      // Click on Sign In
      await page.waitForSelector('[aria-label="Sign in"]', { timeout: 10000 });
      await page.click('[aria-label="Sign in"]');
      await this.humanDelay();

      // Click Create Account
      await page.waitForSelector('text=Create account', { timeout: 10000 });
      await page.click('text=Create account');
      await this.humanDelay();

      // Click "For personal use"
      await page.waitForSelector('text=For my personal use', { timeout: 10000 });
      await page.click('text=For my personal use');
      await this.humanDelay();

      // Fill in the form
      return await this.fillSignupForm(page, accountData);
      
    } catch (error) {
      throw new Error(`YouTube bypass failed: ${error.message}`);
    }
  }

  async createViaDrive(page, accountData) {
    try {
      // Navigate to Google Drive
      await page.goto('https://drive.google.com', { waitUntil: 'networkidle2' });
      await this.humanDelay();

      // Click on "Go to Google Drive"
      try {
        await page.waitForSelector('text=Go to Google Drive', { timeout: 5000 });
        await page.click('text=Go to Google Drive');
        await this.humanDelay();
      } catch (e) {
        // Already on sign-in page
      }

      // Click Create Account
      await page.waitForSelector('text=Create account', { timeout: 10000 });
      await page.click('text=Create account');
      await this.humanDelay();

      // Click "For personal use"
      await page.waitForSelector('text=For my personal use', { timeout: 10000 });
      await page.click('text=For my personal use');
      await this.humanDelay();

      return await this.fillSignupForm(page, accountData);
      
    } catch (error) {
      throw new Error(`Drive bypass failed: ${error.message}`);
    }
  }

  async createViaDirect(page, accountData) {
    try {
      // Navigate directly to Gmail signup
      await page.goto('https://accounts.google.com/signup/v2/webcreateaccount?flowName=GlifWebSignIn&flowEntry=SignUp', 
        { waitUntil: 'networkidle2' });
      await this.humanDelay();

      return await this.fillSignupForm(page, accountData);
      
    } catch (error) {
      throw new Error(`Direct signup failed: ${error.message}`);
    }
  }

  async createViaPhotos(page, accountData) {
    try {
      // Navigate to Google Photos
      await page.goto('https://photos.google.com', { waitUntil: 'networkidle2' });
      await this.humanDelay();

      // Click on "Go to Google Photos"
      try {
        await page.waitForSelector('text=Go to Google Photos', { timeout: 5000 });
        await page.click('text=Go to Google Photos');
        await this.humanDelay();
      } catch (e) {
        // May already be on sign-in
      }

      // Look for sign-in or create account
      await page.waitForSelector('text=Create account', { timeout: 10000 });
      await page.click('text=Create account');
      await this.humanDelay();

      // Click "For personal use"
      await page.waitForSelector('text=For my personal use', { timeout: 10000 });
      await page.click('text=For my personal use');
      await this.humanDelay();

      return await this.fillSignupForm(page, accountData);
      
    } catch (error) {
      throw new Error(`Photos bypass failed: ${error.message}`);
    }
  }

  async fillSignupForm(page, accountData) {
    try {
      // Fill First Name
      await page.waitForSelector('input[name="firstName"]', { timeout: 10000 });
      await page.type('input[name="firstName"]', accountData.firstName, 
        { delay: this.getRandomDelay(80, 150) });
      await this.humanDelay();

      // Fill Last Name
      await page.type('input[name="lastName"]', accountData.lastName, 
        { delay: this.getRandomDelay(80, 150) });
      await this.humanDelay();

      // Click Next
      await page.click('button:has-text("Next")');
      await this.humanDelay(2000, 4000);

      // Fill Birth Date
      await page.waitForSelector('select[name="month"]', { timeout: 10000 });
      await page.selectOption('select[name="month"]', accountData.birthDate.month.toString());
      await this.humanDelay();

      await page.type('input[name="day"]', accountData.birthDate.day.toString(), 
        { delay: this.getRandomDelay(100, 200) });
      await this.humanDelay();

      await page.type('input[name="year"]', accountData.birthDate.year.toString(), 
        { delay: this.getRandomDelay(100, 200) });
      await this.humanDelay();

      // Select Gender
      await page.selectOption('select[name="gender"]', accountData.gender);
      await this.humanDelay();

      // Click Next
      await page.click('button:has-text("Next")');
      await this.humanDelay(2000, 4000);

      // Choose Gmail address
      await page.waitForSelector('input[name="Username"]', { timeout: 10000 });
      
      // Extract username from email
      const username = accountData.email.split('@')[0];
      await page.type('input[name="Username"]', username, 
        { delay: this.getRandomDelay(100, 200) });
      await this.humanDelay();

      // Click Next
      await page.click('button:has-text("Next")');
      await this.humanDelay(2000, 4000);

      // Handle username availability
      try {
        await page.waitForSelector('text=That username is taken', { timeout: 3000 });
        // Try suggested username
        const suggestions = await page.$$('button[data-action="selectSuggestion"]');
        if (suggestions.length > 0) {
          await suggestions[0].click();
          await this.humanDelay();
        } else {
          throw new Error('Username not available and no suggestions');
        }
      } catch (e) {
        // Username is available, continue
      }

      // Fill Password
      await page.waitForSelector('input[name="Passwd"]', { timeout: 10000 });
      await page.type('input[name="Passwd"]', accountData.password, 
        { delay: this.getRandomDelay(100, 200) });
      await this.humanDelay();

      // Confirm Password
      await page.type('input[name="ConfirmPasswd"]', accountData.password, 
        { delay: this.getRandomDelay(100, 200) });
      await this.humanDelay();

      // Click Next
      await page.click('button:has-text("Next")');
      await this.humanDelay(3000, 5000);

      // Handle phone verification page
      const isPhoneRequired = await this.handlePhoneVerificationPage(page, accountData);
      
      if (isPhoneRequired) {
        throw new Error('Phone verification required - bypass failed');
      }

      // Accept Terms of Service
      await page.waitForSelector('button:has-text("I agree")', { timeout: 15000 });
      await page.click('button:has-text("I agree")');
      await this.humanDelay(3000, 5000);

      // Check if account was created successfully
      const success = await this.verifyAccountCreation(page);
      
      return { success };

    } catch (error) {
      throw new Error(`Form filling failed: ${error.message}`);
    }
  }

  async handlePhoneVerificationPage(page, accountData) {
    try {
      // Wait to see if phone verification appears
      await page.waitForTimeout(3000);
      
      const phoneInputExists = await page.$('input[name="phoneNumber"]') !== null;
      
      if (phoneInputExists) {
        // Try to skip phone verification
        const skipButton = await page.$('button:has-text("Skip")');
        if (skipButton) {
          await skipButton.click();
          await this.humanDelay();
          return false; // Successfully skipped
        }
        
        // Try alternative skip methods
        const notNowButton = await page.$('button:has-text("Not now")');
        if (notNowButton) {
          await notNowButton.click();
          await this.humanDelay();
          return false;
        }
        
        // Try adding recovery email instead
        const recoveryEmailButton = await page.$('text=Add recovery email instead');
        if (recoveryEmailButton) {
          await recoveryEmailButton.click();
          await this.humanDelay();
          
          // Fill recovery email
          await page.type('input[type="email"]', accountData.recoveryEmail, 
            { delay: this.getRandomDelay(100, 200) });
          await this.humanDelay();
          
          await page.click('button:has-text("Next")');
          await this.humanDelay();
          
          return false; // Successfully used recovery email
        }
        
        return true; // Phone verification required and can't skip
      }
      
      return false; // No phone verification required
      
    } catch (error) {
      this.logger.debug(`Phone verification handling error: ${error.message}`);
      return false; // Assume no phone verification if error
    }
  }

  async verifyAccountCreation(page) {
    try {
      // Look for success indicators
      const successIndicators = [
        'Welcome to your Google Account',
        'account.google.com',
        'myaccount.google.com',
        'gmail.com'
      ];

      for (const indicator of successIndicators) {
        try {
          await page.waitForSelector(`text=${indicator}`, { timeout: 5000 });
          return true;
        } catch (e) {
          // Try next indicator
        }
      }

      // Check URL for success
      const url = page.url();
      if (url.includes('myaccount.google.com') || 
          url.includes('accounts.google.com/ManageAccount') ||
          url.includes('gmail.com')) {
        return true;
      }

      return false;
      
    } catch (error) {
      this.logger.debug(`Account verification error: ${error.message}`);
      return false;
    }
  }

  async configurePage(page, profile) {
    // Set user agent
    await page.setUserAgent(profile.userAgent);
    
    // Set viewport
    await page.setViewport(profile.viewport);
    
    // Set timezone
    await page.emulateTimezone(profile.timezone);
    
    // Set locale
    await page.setExtraHTTPHeaders({
      'Accept-Language': profile.locale
    });

    // Enable stealth mode features
    await page.evaluateOnNewDocument(() => {
      // Remove webdriver property
      delete navigator.__proto__.webdriver;
      
      // Mock chrome property
      window.chrome = {
        runtime: {},
        loadTimes: function() {},
        csi: function() {},
        app: {}
      };
      
      // Mock plugins
      Object.defineProperty(navigator, 'plugins', {
        get: function() { return [1, 2, 3, 4, 5]; }
      });
    });
  }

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

  // Enhanced human delay function with contextual variations
  async realisticHumanDelay(context, actionType, complexity = 1) {
    // Base delay based on action type
    const baseDelays = {
      'typing': { min: 50, max: 200 },
      'clicking': { min: 100, max: 500 },
      'navigation': { min: 2000, max: 5000 },
      'reading': { min: 5000, max: 15000 },
      'form_filling': { min: 1000, max: 3000 },
      'scrolling': { min: 500, max: 2000 }
    };

    const baseDelay = this.getRandomDelay(
      baseDelays[actionType]?.min || min, 
      baseDelays[actionType]?.max || max
    );

    // Add cognitive processing time based on complexity
    const cognitiveDelay = complexity * this.getRandomDelay(500, 2000);

    // Add fatigue factor (increases with consecutive actions)
    const fatigueFactor = (context.consecutiveActions || 0) * 0.05;
    const fatigueDelay = baseDelay * fatigueFactor;

    // Add occasional longer pauses
    const longPause = Math.random() < 0.1 ? this.getRandomDelay(10000, 30000) : 0;

    const totalDelay = baseDelay + cognitiveDelay + fatigueDelay + longPause;

    // Simulate micro-breaks during longer delays
    if (totalDelay > 5000) {
      await this.simulateNaturalBreaks(totalDelay);
    } else {
      await this.delay(totalDelay);
    }
  }

  // Helper function to simulate natural breaks during long delays
  async simulateNaturalBreaks(totalDelay) {
    let remainingDelay = totalDelay;
    
    while (remainingDelay > 0) {
      // Break delay into smaller chunks
      const chunkSize = Math.min(remainingDelay, this.getRandomDelay(2000, 5000));
      await this.delay(chunkSize);
      
      // Occasionally add micro-pauses
      if (Math.random() < 0.3 && remainingDelay > chunkSize) {
        const microPause = this.getRandomDelay(500, 2000);
        await this.delay(microPause);
        remainingDelay -= microPause;
      }
      
      remainingDelay -= chunkSize;
    }
  }

  // Simulate realistic mouse movements
  async simulateMouseMovement(page, startPoint, endPoint) {
    // Generate a curved path rather than straight line
    const path = this.generateCurvedPath(startPoint, endPoint);
    
    for (let i = 0; i < path.length; i++) {
      const point = path[i];
      await page.mouse.move(point.x, point.y);
      
      // Variable speed based on distance and direction changes
      const speed = this.calculateMovementSpeed(point, path, i);
      await this.delay(speed);
      
      // Occasional micro-hesitations
      if (Math.random() < 0.05) {
        await this.delay(this.getRandomDelay(100, 500));
      }
    }
  }

  // Generate a natural curved path
  generateCurvedPath(start, end) {
    const points = [];
    const steps = 20 + Math.floor(Math.random() * 30);
    
    // Add some control points for curvature
    const controlPoint1 = {
      x: start.x + (end.x - start.x) * 0.3 + this.getRandomOffset(50),
      y: start.y + (end.y - start.y) * 0.2 + this.getRandomOffset(50)
    };
    
    const controlPoint2 = {
      x: start.x + (end.x - start.x) * 0.7 + this.getRandomOffset(50),
      y: start.y + (end.y - start.y) * 0.8 + this.getRandomOffset(50)
    };
    
    // Generate points along a bezier curve
    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      const x = this.bezier(start.x, controlPoint1.x, controlPoint2.x, end.x, t);
      const y = this.bezier(start.y, controlPoint1.y, controlPoint2.y, end.y, t);
      points.push({ x, y });
    }
    
    return points;
  }

  // Calculate movement speed based on position in path
  calculateMovementSpeed(point, path, index) {
    // Start and end slower, faster in the middle
    const progress = index / (path.length - 1);
    const speedFactor = 1 - Math.abs(progress - 0.5) * 2; // Range: 0-1
    
    // Base speed with some randomness
    const baseSpeed = this.getRandomDelay(10, 50);
    
    // Slower at start/end, faster in middle
    return baseSpeed * (0.5 + speedFactor * 0.5);
  }

  // Generate random offset for natural movement
  getRandomOffset(maxOffset) {
    return (Math.random() * 2 - 1) * maxOffset;
  }

  // Bezier curve calculation
  bezier(p0, p1, p2, p3, t) {
    const u = 1 - t;
    const tt = t * t;
    const uu = u * u;
    const uuu = uu * u;
    const ttt = tt * t;
    
    return uuu * p0 + 3 * uu * t * p1 + 3 * u * tt * p2 + ttt * p3;
  }

  async delay(min, max = null) {
    const delayTime = max ? Math.random() * (max - min) + min : min;
    await new Promise(resolve => setTimeout(resolve, delayTime));
  }

  async stop() {
    this.shouldStop = true;
    this.logger.info('Stopping account creation...');
    
    if (this.currentBrowser) {
      await this.currentBrowser.close();
      this.currentBrowser = null;
    }
  }

  async cleanup() {
    await this.profileManager.cleanup();
    this.progressMonitor.cleanup();
    this.errorHandler.cleanup();
    
    if (this.currentBrowser) {
      await this.currentBrowser.close();
    }
    
    // Stop resource monitoring
    this.stopResourceMonitoring();
    
    this.logger.info('Gmail Creator cleanup completed');
  }

  getStats() {
    const baseStats = {
      ...this.stats,
      isRunning: this.isRunning,
      accountsCreated: this.createdAccounts.length
    };

    // Add progress monitoring data if available
    if (this.progressMonitor && this.progressMonitor.sessionData.status !== 'idle') {
      baseStats.progressData = this.progressMonitor.getProgressData();
      baseStats.realTimeStats = this.progressMonitor.realTimeStats;
    }

    // Add error statistics
    if (this.errorHandler) {
      baseStats.errorStats = this.errorHandler.getErrorStatistics();
    }

    return baseStats;
  }

  async exportToCSV(filePath = null) {
    const outputPath = filePath || this.config.output.csvPath;
    await this.csvExporter.exportAccounts(this.createdAccounts, outputPath);
    return outputPath;
  }

  // Monitor success rates and detection indicators
  monitorPerformanceIndicators() {
    // This function would typically be called periodically to log metrics
    const stats = this.getStats();
    
    // Log success rate
    if (stats.totalAttempts > 0) {
      const successRate = stats.successCount / stats.totalAttempts;
      this.logger.metric('successRate', successRate);
    }
    
    // Log phone bypass success rate
    if (stats.totalAttempts > 0) {
      const phoneBypassRate = stats.phoneBypassSuccess / stats.totalAttempts;
      this.logger.metric('phoneBypassSuccessRate', phoneBypassRate);
    }
    
    // Log average time per account
    if (stats.successCount > 0 && stats.startTime && stats.endTime) {
      const totalTime = stats.endTime - stats.startTime;
      const avgTimePerAccount = totalTime / stats.successCount;
      this.logger.metric('avgTimePerAccount', avgTimePerAccount);
    }
    
    // Log error patterns
    if (this.errorHandler) {
      const errorStats = this.errorHandler.getErrorStatistics();
      this.logger.metric('errorPatterns', errorStats);
    }
  }

  // Log detailed execution information for troubleshooting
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

  // Log performance metrics for analysis
  logPerformanceMetrics(method, duration, success, error = null) {
    this.logger.metric('bypassMethodPerformance', {
      method: method,
      duration: duration,
      success: success,
      error: error?.message || null,
      timestamp: new Date().toISOString()
    });
  }

  // Update the fallback method to use browser pool
  async createAccountWithPhoneBypassFallback(accountData, profile, context = {}) {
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

    // Use sequential execution with browser pool
    for (const method of availableMethods) {
      let browser = null;
      try {
        this.progressMonitor.updateProgress('phoneBypassAttempt', { method });
        context.currentMethod = method;
        
        this.logger.phoneBypassAttempt(method);
        
        // Acquire browser from pool
        browser = await this.browserPool.acquire(profile);
        const result = await this.executeBypassMethodWithBrowser(method, accountData, profile, browser, context);
        
        if (result.success) {
          this.progressMonitor.updateProgress('phoneBypassSuccess', { method });
          this.logger.phoneBypassSuccess(method);
          this.stats.phoneBypassSuccess++;
          return { success: true, bypassMethod: method };
        }
        
      } catch (error) {
        this.logger.warn(`Phone bypass method ${method} failed: ${error.message}`);
        continue;
      } finally {
        // Release browser back to pool
        if (browser) {
          try {
            await this.browserPool.release(browser);
          } catch (releaseError) {
            this.logger.warn(`Failed to release browser for method ${method}:`, releaseError.message);
          }
        }
      }
    }

    return { success: false, error: 'All phone bypass methods failed' };
  }

  // Get base delay for a specific action type based on historical data and context
  getBaseDelayForAction(actionType, profile = null, context = {}) {
    // Base delays based on action type
    const baseDelays = {
      'typing': { min: 50, max: 200 },
      'clicking': { min: 100, max: 500 },
      'navigation': { min: 2000, max: 5000 },
      'reading': { min: 5000, max: 15000 },
      'form_filling': { min: 1000, max: 3000 },
      'scrolling': { min: 500, max: 2000 },
      'phone_bypass': { min: 10000, max: 30000 },
      'account_creation': { min: 30000, max: 60000 }
    };

    // Get base delay range for action type
    let delayRange = baseDelays[actionType] || { min: 1000, max: 3000 };

    // Adjust based on profile health if available
    if (profile && profile.performance) {
      const profileHealth = this.profileManager.calculateProfileHealth(profile);
      
      // Unhealthy profiles need longer delays to appear more human
      if (profileHealth < 0.4) {
        delayRange.min *= 1.5;
        delayRange.max *= 2.0;
      }
      // Healthy profiles can be slightly faster
      else if (profileHealth > 0.8) {
        delayRange.min *= 0.8;
        delayRange.max *= 0.9;
      }
    }

    // Adjust based on time of day (Google may be more vigilant at certain times)
    const hour = new Date().getHours();
    let timeAdjustment = 1.0;
    
    if (hour >= 0 && hour <= 6) { // Early morning
      timeAdjustment = 1.3;
    } else if (hour >= 9 && hour <= 17) { // Business hours
      timeAdjustment = 0.9;
    } else if (hour >= 22 || hour <= 1) { // Late night
      timeAdjustment = 1.5;
    }

    delayRange.min *= timeAdjustment;
    delayRange.max *= timeAdjustment;

    // Apply anti-detection configuration if available
    if (this.config.antiDetection) {
      const antiDetection = this.config.antiDetection;
      delayRange.min = Math.max(delayRange.min, antiDetection.minActionDelay || 0);
      delayRange.max = Math.min(delayRange.max, antiDetection.maxActionDelay || Infinity);
    }

    return delayRange;
  }

  // Calculate contextual variation for delays based on multiple factors
  calculateContextualVariation(actionType, profile = null, context = {}) {
    let variation = 0;
    
    // Base variation based on action type
    const baseVariations = {
      'typing': 0.3,
      'clicking': 0.4,
      'navigation': 0.5,
      'reading': 0.6,
      'form_filling': 0.4,
      'scrolling': 0.3,
      'phone_bypass': 0.7,
      'account_creation': 0.8
    };
    
    variation = baseVariations[actionType] || 0.4;

    // Adjust based on profile health
    if (profile && profile.performance) {
      const profileHealth = this.profileManager.calculateProfileHealth(profile);
      
      // Unhealthy profiles need more variation to appear human
      if (profileHealth < 0.4) {
        variation *= 1.5;
      }
      // Healthy profiles can have less variation
      else if (profileHealth > 0.8) {
        variation *= 0.8;
      }
    }

    // Adjust based on consecutive actions (fatigue factor)
    if (context.consecutiveActions && context.consecutiveActions > 5) {
      variation *= (1 + (context.consecutiveActions / 20));
    }

    // Adjust based on error history
    if (context.errorHistory && context.errorHistory.length > 0) {
      const recentErrors = context.errorHistory.slice(-5);
      const errorCount = recentErrors.filter(e => 
        e.includes('captcha') || 
        e.includes('rate limit') || 
        e.includes('unusual activity')
      ).length;
      
      if (errorCount > 0) {
        variation *= (1 + (errorCount * 0.2));
      }
    }

    return Math.min(variation, 2.0); // Cap variation at 200%
  }

  // Simulate cognitive processing delay to mimic human thinking time
  simulateCognitiveProcessingDelay(complexity = 1, profile = null, context = {}) {
    // Base cognitive delay based on complexity
    let baseDelay = complexity * this.getRandomDelay(1000, 3000);
    
    // Adjust based on profile health
    if (profile && profile.performance) {
      const profileHealth = this.profileManager.calculateProfileHealth(profile);
      
      // Unhealthy profiles need longer cognitive delays
      if (profileHealth < 0.4) {
        baseDelay *= 1.8;
      }
      // Healthy profiles can have shorter delays
      else if (profileHealth > 0.8) {
        baseDelay *= 0.7;
      }
    }

    // Adjust based on time of day and fatigue
    const hour = new Date().getHours();
    let timeFactor = 1.0;
    
    if (hour >= 0 && hour <= 6) { // Early morning (drowsy)
      timeFactor = 1.5;
    } else if (hour >= 12 && hour <= 14) { // After lunch (slower)
      timeFactor = 1.3;
    } else if (hour >= 22 || hour <= 1) { // Late night (tired)
      timeFactor = 2.0;
    }

    baseDelay *= timeFactor;

    // Add occasional longer pauses for realism
    if (Math.random() < 0.15) { // 15% chance of longer pause
      baseDelay += this.getRandomDelay(5000, 15000);
    }

    return baseDelay;
  }

  // Execute natural behavior simulation for more human-like interactions
  async executeNaturalBehaviorSimulation(page, profile = null, context = {}) {
    // Simulate natural scrolling behavior
    await this.simulateNaturalScrolling(page, context);
    
    // Simulate natural mouse movements
    await this.simulateNaturalMouseMovements(page, context);
    
    // Simulate natural reading behavior
    await this.simulateNaturalReading(page, context);
    
    // Simulate natural form interaction
    await this.simulateNaturalFormInteraction(page, context);
  }

  // Simulate natural scrolling behavior
  async simulateNaturalScrolling(page, context = {}) {
    try {
      const viewportHeight = page.viewport().height;
      const bodyHandle = await page.$('body');
      const boundingBox = await bodyHandle.boundingBox();
      const pageHeight = boundingBox.height;
      await bodyHandle.dispose();
      
      // Scroll down the page in a natural way
      let currentScroll = 0;
      const maxScroll = Math.min(pageHeight - viewportHeight, 3000); // Limit to 3000px
      
      while (currentScroll < maxScroll) {
        // Scroll by a random amount
        const scrollAmount = this.getRandomDelay(100, Math.min(500, maxScroll - currentScroll));
        currentScroll += scrollAmount;
        
        await page.evaluate(scrollPos => {
          window.scrollTo(0, scrollPos);
        }, currentScroll);
        
        // Natural delay between scrolls
        await this.humanDelay(500, 2000);
        
        // Occasionally scroll back up slightly
        if (Math.random() < 0.3 && currentScroll > 200) {
          const scrollBack = this.getRandomDelay(50, 150);
          currentScroll = Math.max(0, currentScroll - scrollBack);
          await page.evaluate(scrollPos => {
            window.scrollTo(0, scrollPos);
          }, currentScroll);
          await this.humanDelay(300, 1000);
        }
      }
      
      // Scroll back to top
      await page.evaluate(() => window.scrollTo(0, 0));
      await this.humanDelay(500, 1500);
      
    } catch (error) {
      this.logger.debug(`Natural scrolling simulation error: ${error.message}`);
    }
  }

  // Simulate natural mouse movements
  async simulateNaturalMouseMovements(page, context = {}) {
    try {
      // Get viewport dimensions
      const viewport = page.viewport();
      
      // Generate random points to move the mouse between
      const points = [];
      const pointCount = this.getRandomDelay(3, 8);
      
      for (let i = 0; i < pointCount; i++) {
        points.push({
          x: this.getRandomDelay(0, viewport.width),
          y: this.getRandomDelay(0, viewport.height)
        });
      }
      
      // Move mouse between points with natural timing
      for (let i = 0; i < points.length; i++) {
        await page.mouse.move(points[i].x, points[i].y);
        
        // Variable speed based on distance
        const speed = i === 0 ? 100 : this.calculateMovementSpeed(points[i-1], [points[i]], 0);
        await this.delay(speed);
        
        // Occasional pauses
        if (Math.random() < 0.2) {
          await this.delay(this.getRandomDelay(200, 1000));
        }
      }
      
    } catch (error) {
      this.logger.debug(`Natural mouse movement simulation error: ${error.message}`);
    }
  }

  // Simulate natural reading behavior
  async simulateNaturalReading(page, context = {}) {
    try {
      // Get all text elements on the page
      const textElements = await page.$$('p, h1, h2, h3, h4, h5, h6, span, div');
      
      if (textElements.length > 0) {
        // Select a random subset of elements to "read"
        const elementsToRead = Math.min(
          this.getRandomDelay(2, Math.min(5, textElements.length)),
          textElements.length
        );
        
        for (let i = 0; i < elementsToRead; i++) {
          const randomIndex = Math.floor(Math.random() * textElements.length);
          const element = textElements[randomIndex];
          
          try {
            // Get element position for mouse movement
            const boundingBox = await element.boundingBox();
            if (boundingBox) {
              // Move mouse to element
              await page.mouse.move(
                boundingBox.x + boundingBox.width / 2,
                boundingBox.y + boundingBox.height / 2
              );
              
              // Simulate reading time based on content length
              const content = await page.evaluate(el => el.textContent, element);
              const readingTime = Math.min(
                10000, // Cap at 10 seconds
                Math.max(1000, content.length * 50) // ~50ms per character
              );
              
              await this.delay(readingTime);
            }
          } catch (elementError) {
            // Continue with next element if one fails
            continue;
          }
        }
      }
    } catch (error) {
      this.logger.debug(`Natural reading simulation error: ${error.message}`);
    }
  }

  // Simulate natural form interaction
  async simulateNaturalFormInteraction(page, context = {}) {
    try {
      // Find form elements
      const inputElements = await page.$$('input, textarea, select');
      
      if (inputElements.length > 0) {
        // Interact with a random subset of form elements
        const elementsToInteract = Math.min(
          this.getRandomDelay(1, Math.min(3, inputElements.length)),
          inputElements.length
        );
        
        for (let i = 0; i < elementsToInteract; i++) {
          const randomIndex = Math.floor(Math.random() * inputElements.length);
          const element = inputElements[randomIndex];
          
          try {
            // Move mouse to element
            const boundingBox = await element.boundingBox();
            if (boundingBox) {
              await page.mouse.move(
                boundingBox.x + boundingBox.width / 2,
                boundingBox.y + boundingBox.height / 2
              );
              
              // Short hover
              await this.delay(this.getRandomDelay(100, 500));
              
              // Click on element
              await element.click();
              await this.delay(this.getRandomDelay(200, 800));
              
              // For text inputs, simulate typing
              const tagName = await page.evaluate(el => el.tagName.toLowerCase(), element);
              if (tagName === 'input' || tagName === 'textarea') {
                // Get input type
                const inputType = await page.evaluate(el => el.type, element);
                if (inputType !== 'submit' && inputType !== 'button' && inputType !== 'checkbox' && inputType !== 'radio') {
                  // Simulate typing a few characters
                  const charsToType = this.getRandomDelay(1, 5);
                  for (let j = 0; j < charsToType; j++) {
                    await page.keyboard.press('Backspace');
                    await this.delay(this.getRandomDelay(50, 200));
                  }
                }
              }
            }
          } catch (elementError) {
            // Continue with next element if one fails
            continue;
          }
        }
      }
    } catch (error) {
      this.logger.debug(`Natural form interaction simulation error: ${error.message}`);
    }
  }

  // Check if system resources are within limits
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
    
    // Check CPU usage (simplified check)
    if (this.config.resourceLimits?.maxCpuUsage) {
      // In a real implementation, we would use a library like 'os-utils' to get actual CPU usage
      // For now, we'll use a placeholder
      this.logger.debug('CPU usage check not implemented in this simplified version');
    }
    
    return true;
  }

  // Monitor system resources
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

  // Implement graceful degradation when system is under stress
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

  // Ensure account data consistency during parallel processing
  cloneAccountData(accountData) {
    // Create a deep clone of account data to prevent race conditions
    return JSON.parse(JSON.stringify(accountData));
  }

  // Validate account data consistency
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

  // Implement proper error handling and rollback mechanisms
  async handleAccountCreationError(error, accountData, context) {
    this.logger.error('Account creation error:', error);
    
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

  // Rollback partial account creation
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
}

module.exports = GmailCreator;