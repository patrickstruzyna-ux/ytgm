const EventEmitter = require('events');

class ProgressMonitor extends EventEmitter {
  constructor(config, logger) {
    super();
    this.config = config;
    this.logger = logger;
    this.sessionData = {
      sessionId: null,
      startTime: null,
      endTime: null,
      targetCount: 0,
      currentCount: 0,
      successCount: 0,
      failureCount: 0,
      retryCount: 0,
      vpnRotations: 0,
      phoneBypassAttempts: 0,
      phoneBypassSuccesses: 0,
      currentVPNServer: null,
      currentVPNIP: null,
      estimatedCompletion: null,
      averageTimePerAccount: 0,
      lastAccountCreated: null,
      errors: [],
      status: 'idle' // idle, running, paused, completed, failed
    };
    
    this.realTimeStats = {
      accountsPerHour: 0,
      successRate: 0,
      timeRemaining: 0,
      currentBatch: 0,
      totalBatches: 0
    };

    this.listeners = new Set();
    this.updateInterval = null;
  }

  startSession(targetCount, sessionId = null) {
    this.sessionData = {
      ...this.sessionData,
      sessionId: sessionId || this.generateSessionId(),
      startTime: Date.now(),
      endTime: null,
      targetCount: targetCount,
      currentCount: 0,
      successCount: 0,
      failureCount: 0,
      retryCount: 0,
      vpnRotations: 0,
      phoneBypassAttempts: 0,
      phoneBypassSuccesses: 0,
      estimatedCompletion: null,
      averageTimePerAccount: 0,
      lastAccountCreated: null,
      errors: [],
      status: 'running'
    };

    this.realTimeStats.totalBatches = Math.ceil(targetCount / this.config.batchSize);
    
    this.logger.info(`Progress monitoring session started: ${this.sessionData.sessionId}`);
    this.startRealTimeUpdates();
    this.emit('sessionStarted', this.getProgressData());
  }

  updateProgress(type, data = {}) {
    const now = Date.now();
    
    switch (type) {
      case 'accountStarted':
        this.sessionData.currentCount++;
        this.realTimeStats.currentBatch = Math.ceil(this.sessionData.currentCount / this.config.batchSize);
        break;
        
      case 'accountSuccess':
        this.sessionData.successCount++;
        this.sessionData.lastAccountCreated = {
          email: data.email,
          timestamp: now,
          vpnIP: data.vpnIP
        };
        break;
        
      case 'accountFailure':
        this.sessionData.failureCount++;
        if (data.error) {
          this.addError(data.error, 'account_creation');
        }
        break;
        
      case 'retry':
        this.sessionData.retryCount++;
        break;
        
      case 'vpnRotation':
        this.sessionData.vpnRotations++;
        this.sessionData.currentVPNServer = data.server;
        this.sessionData.currentVPNIP = data.newIP;
        break;
        
      case 'phoneBypassAttempt':
        this.sessionData.phoneBypassAttempts++;
        break;
        
      case 'phoneBypassSuccess':
        this.sessionData.phoneBypassSuccesses++;
        break;
    }

    this.calculateRealTimeStats();
    this.emit('progressUpdated', this.getProgressData());
  }

  calculateRealTimeStats() {
    const now = Date.now();
    const elapsed = now - this.sessionData.startTime;
    const elapsedHours = elapsed / (1000 * 60 * 60);
    
    // Calculate accounts per hour
    if (elapsedHours > 0) {
      this.realTimeStats.accountsPerHour = this.sessionData.successCount / elapsedHours;
    }
    
    // Calculate success rate
    const totalAttempts = this.sessionData.successCount + this.sessionData.failureCount;
    if (totalAttempts > 0) {
      this.realTimeStats.successRate = (this.sessionData.successCount / totalAttempts) * 100;
    }
    
    // Calculate average time per account
    if (this.sessionData.successCount > 0) {
      this.sessionData.averageTimePerAccount = elapsed / this.sessionData.successCount;
    }
    
    // Estimate completion time
    const remaining = this.sessionData.targetCount - this.sessionData.successCount;
    if (this.realTimeStats.accountsPerHour > 0) {
      const hoursRemaining = remaining / this.realTimeStats.accountsPerHour;
      this.realTimeStats.timeRemaining = hoursRemaining * 60 * 60 * 1000; // Convert to milliseconds
      this.sessionData.estimatedCompletion = now + this.realTimeStats.timeRemaining;
    }
  }

  addError(error, category = 'general') {
    this.sessionData.errors.push({
      timestamp: Date.now(),
      category: category,
      message: error.message || error,
      stack: error.stack || null
    });
    
    // Keep only last 100 errors to prevent memory issues
    if (this.sessionData.errors.length > 100) {
      this.sessionData.errors = this.sessionData.errors.slice(-100);
    }
  }

  pauseSession() {
    this.sessionData.status = 'paused';
    this.stopRealTimeUpdates();
    this.emit('sessionPaused', this.getProgressData());
    this.logger.info('Progress monitoring session paused');
  }

  resumeSession() {
    this.sessionData.status = 'running';
    this.startRealTimeUpdates();
    this.emit('sessionResumed', this.getProgressData());
    this.logger.info('Progress monitoring session resumed');
  }

  completeSession(success = true) {
    this.sessionData.endTime = Date.now();
    this.sessionData.status = success ? 'completed' : 'failed';
    this.stopRealTimeUpdates();
    
    const duration = this.sessionData.endTime - this.sessionData.startTime;
    const finalData = {
      ...this.getProgressData(),
      totalDuration: duration,
      finalStats: this.generateFinalReport()
    };
    
    this.emit('sessionCompleted', finalData);
    this.logger.info(`Progress monitoring session completed: ${this.sessionData.sessionId}`);
    
    return finalData;
  }

  generateFinalReport() {
    const duration = (this.sessionData.endTime || Date.now()) - this.sessionData.startTime;
    const durationHours = duration / (1000 * 60 * 60);
    
    return {
      sessionId: this.sessionData.sessionId,
      duration: duration,
      durationFormatted: this.formatDuration(duration),
      targetCount: this.sessionData.targetCount,
      successCount: this.sessionData.successCount,
      failureCount: this.sessionData.failureCount,
      retryCount: this.sessionData.retryCount,
      successRate: this.realTimeStats.successRate,
      accountsPerHour: this.realTimeStats.accountsPerHour,
      vpnRotations: this.sessionData.vpnRotations,
      phoneBypassAttempts: this.sessionData.phoneBypassAttempts,
      phoneBypassSuccesses: this.sessionData.phoneBypassSuccesses,
      phoneBypassRate: this.sessionData.phoneBypassAttempts > 0 ? 
        (this.sessionData.phoneBypassSuccesses / this.sessionData.phoneBypassAttempts) * 100 : 0,
      errorCount: this.sessionData.errors.length,
      completed: this.sessionData.successCount >= this.sessionData.targetCount
    };
  }

  getProgressData() {
    const percentage = this.sessionData.targetCount > 0 ? 
      (this.sessionData.successCount / this.sessionData.targetCount) * 100 : 0;
    
    return {
      sessionId: this.sessionData.sessionId,
      status: this.sessionData.status,
      startTime: this.sessionData.startTime,
      currentTime: Date.now(),
      targetCount: this.sessionData.targetCount,
      currentCount: this.sessionData.currentCount,
      successCount: this.sessionData.successCount,
      failureCount: this.sessionData.failureCount,
      retryCount: this.sessionData.retryCount,
      percentage: percentage,
      vpnRotations: this.sessionData.vpnRotations,
      currentVPNServer: this.sessionData.currentVPNServer,
      currentVPNIP: this.sessionData.currentVPNIP,
      phoneBypassAttempts: this.sessionData.phoneBypassAttempts,
      phoneBypassSuccesses: this.sessionData.phoneBypassSuccesses,
      lastAccountCreated: this.sessionData.lastAccountCreated,
      estimatedCompletion: this.sessionData.estimatedCompletion,
      averageTimePerAccount: this.sessionData.averageTimePerAccount,
      realTimeStats: { ...this.realTimeStats },
      recentErrors: this.sessionData.errors.slice(-5) // Last 5 errors
    };
  }

  startRealTimeUpdates() {
    if (this.updateInterval) {
      clearInterval(this.updateInterval);
    }
    
    this.updateInterval = setInterval(() => {
      if (this.sessionData.status === 'running') {
        this.calculateRealTimeStats();
        this.emit('realTimeUpdate', this.getProgressData());
      }
    }, 2000); // Update every 2 seconds
  }

  stopRealTimeUpdates() {
    if (this.updateInterval) {
      clearInterval(this.updateInterval);
      this.updateInterval = null;
    }
  }

  // Utility methods
  generateSessionId() {
    return `session_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
  }

  formatDuration(milliseconds) {
    const seconds = Math.floor(milliseconds / 1000);
    const hours = Math.floor(seconds / 3600);
    const minutes = Math.floor((seconds % 3600) / 60);
    const secs = seconds % 60;
    
    return `${hours.toString().padStart(2, '0')}:${minutes.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}`;
  }

  formatTimeRemaining() {
    if (!this.realTimeStats.timeRemaining) return 'Calculating...';
    return this.formatDuration(this.realTimeStats.timeRemaining);
  }

  getDetailedStats() {
    return {
      session: this.sessionData,
      realTime: this.realTimeStats,
      performance: {
        avgTimePerAccount: this.formatDuration(this.sessionData.averageTimePerAccount),
        estimatedCompletion: this.sessionData.estimatedCompletion ? 
          new Date(this.sessionData.estimatedCompletion).toLocaleString() : null,
        timeRemaining: this.formatTimeRemaining()
      }
    };
  }

  exportSessionData() {
    return {
      sessionInfo: this.sessionData,
      realTimeStats: this.realTimeStats,
      finalReport: this.sessionData.status === 'completed' ? this.generateFinalReport() : null,
      exportedAt: Date.now()
    };
  }

  // Event listener management
  addProgressListener(callback) {
    this.listeners.add(callback);
    this.on('progressUpdated', callback);
    this.on('realTimeUpdate', callback);
  }

  removeProgressListener(callback) {
    this.listeners.delete(callback);
    this.off('progressUpdated', callback);
    this.off('realTimeUpdate', callback);
  }

  cleanup() {
    this.stopRealTimeUpdates();
    this.removeAllListeners();
    this.listeners.clear();
    this.logger.info('Progress monitor cleanup completed');
  }
}

module.exports = ProgressMonitor;