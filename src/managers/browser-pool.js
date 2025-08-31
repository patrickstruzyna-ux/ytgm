const puppeteer = require('puppeteer-extra');
const StealthPlugin = require('puppeteer-extra-plugin-stealth');

// Configure stealth plugin
puppeteer.use(StealthPlugin());

class BrowserInstancePool {
  constructor(config, logger) {
    this.config = config;
    this.logger = logger;
    this.pool = [];
    this.activeInstances = new Map();
    this.maxPoolSize = config.browserPool?.maxSize || 10;
    this.minPoolSize = config.browserPool?.minSize || 2;
    this.preWarmCount = config.browserPool?.preWarmCount || 3;
    this.cleanupInterval = null;
    this.isInitialized = false;
  }

  async initialize() {
    if (this.isInitialized) {
      return;
    }

    this.logger.info('Initializing Browser Instance Pool');
    
    // Pre-warm browser instances
    await this.preWarmInstances();
    
    // Start cleanup interval
    this.startCleanupInterval();
    
    this.isInitialized = true;
    this.logger.info(`Browser Instance Pool initialized with ${this.pool.length} pre-warmed instances`);
  }

  async preWarmInstances() {
    const warmCount = Math.min(this.preWarmCount, this.maxPoolSize);
    
    for (let i = 0; i < warmCount; i++) {
      try {
        const instance = await this.createBrowserInstance();
        this.pool.push({
          id: this.generateInstanceId(),
          browser: instance,
          createdAt: Date.now(),
          lastUsed: Date.now(),
          isAvailable: true
        });
      } catch (error) {
        this.logger.warn(`Failed to pre-warm browser instance ${i + 1}:`, error.message);
      }
    }
  }

  async createBrowserInstance() {
    const browserOptions = {
      headless: this.config.browser?.headless ?? true,
      args: [
        '--no-sandbox',
        '--disable-setuid-sandbox',
        '--disable-dev-shm-usage',
        '--disable-accelerated-2d-canvas',
        '--no-first-run',
        '--no-zygote',
        '--disable-gpu',
        '--disable-features=VizDisplayCompositor'
      ]
    };

    // Add any additional browser arguments from config
    if (this.config.browser?.additionalArgs) {
      browserOptions.args = [...browserOptions.args, ...this.config.browser.additionalArgs];
    }

    return await puppeteer.launch(browserOptions);
  }

  generateInstanceId() {
    return `browser_${Date.now()}_${Math.floor(Math.random() * 10000)}`;
  }

  async acquire(profile = null) {
    // Try to get an available instance from the pool
    let instance = this.pool.find(item => item.isAvailable);
    
    if (instance) {
      // Mark as unavailable and update last used time
      instance.isAvailable = false;
      instance.lastUsed = Date.now();
      instance.profile = profile;
      
      // Add to active instances map
      this.activeInstances.set(instance.id, instance);
      
      this.logger.debug(`Acquired browser instance from pool: ${instance.id}`);
      return instance.browser;
    }
    
    // If no available instances and we're under the max pool size, create a new one
    if (this.pool.length < this.maxPoolSize) {
      try {
        const browser = await this.createBrowserInstance();
        const newInstance = {
          id: this.generateInstanceId(),
          browser: browser,
          createdAt: Date.now(),
          lastUsed: Date.now(),
          isAvailable: false,
          profile: profile
        };
        
        this.pool.push(newInstance);
        this.activeInstances.set(newInstance.id, newInstance);
        
        this.logger.debug(`Created new browser instance: ${newInstance.id}`);
        return browser;
      } catch (error) {
        this.logger.error('Failed to create new browser instance:', error.message);
        throw error;
      }
    }
    
    // If we've reached max pool size, wait for an available instance
    return await this.waitForAvailableInstance();
  }

  async waitForAvailableInstance(timeout = 30000) {
    return new Promise((resolve, reject) => {
      const startTime = Date.now();
      const checkInterval = setInterval(() => {
        const instance = this.pool.find(item => item.isAvailable);
        
        if (instance) {
          clearInterval(checkInterval);
          instance.isAvailable = false;
          instance.lastUsed = Date.now();
          this.activeInstances.set(instance.id, instance);
          this.logger.debug(`Acquired waiting browser instance: ${instance.id}`);
          resolve(instance.browser);
        } else if (Date.now() - startTime > timeout) {
          clearInterval(checkInterval);
          reject(new Error('Timeout waiting for available browser instance'));
        }
      }, 100);
    });
  }

  async release(browser) {
    // Find the instance in our pool
    const instance = this.pool.find(item => item.browser === browser);
    
    if (instance) {
      // Mark as available
      instance.isAvailable = true;
      instance.profile = null;
      
      // Remove from active instances
      this.activeInstances.delete(instance.id);
      
      this.logger.debug(`Released browser instance: ${instance.id}`);
    } else {
      // If not in pool, close the browser directly
      this.logger.warn('Released browser not found in pool, closing directly');
      try {
        await browser.close();
      } catch (error) {
        this.logger.warn('Error closing browser:', error.message);
      }
    }
  }

  async closeInstance(instance) {
    try {
      await instance.browser.close();
      this.logger.debug(`Closed browser instance: ${instance.id}`);
    } catch (error) {
      this.logger.warn(`Error closing browser instance ${instance.id}:`, error.message);
    }
  }

  startCleanupInterval() {
    // Clean up stale instances every 5 minutes
    this.cleanupInterval = setInterval(() => {
      this.cleanupStaleInstances();
    }, 300000); // 5 minutes
  }

  async cleanupStaleInstances() {
    const now = Date.now();
    const staleThreshold = 30 * 60 * 1000; // 30 minutes
    
    // Find stale available instances
    const staleInstances = this.pool.filter(item => 
      item.isAvailable && (now - item.lastUsed) > staleThreshold
    );
    
    // Close and remove stale instances
    for (const instance of staleInstances) {
      await this.closeInstance(instance);
      this.pool = this.pool.filter(item => item.id !== instance.id);
      this.logger.debug(`Cleaned up stale browser instance: ${instance.id}`);
    }
    
    // Ensure we maintain minimum pool size
    if (this.pool.length < this.minPoolSize) {
      const needed = this.minPoolSize - this.pool.length;
      for (let i = 0; i < needed; i++) {
        try {
          const instance = await this.createBrowserInstance();
          this.pool.push({
            id: this.generateInstanceId(),
            browser: instance,
            createdAt: Date.now(),
            lastUsed: Date.now(),
            isAvailable: true
          });
        } catch (error) {
          this.logger.warn('Failed to create replacement browser instance:', error.message);
        }
      }
    }
  }

  async cleanup() {
    // Clear cleanup interval
    if (this.cleanupInterval) {
      clearInterval(this.cleanupInterval);
      this.cleanupInterval = null;
    }
    
    // Close all browser instances
    for (const instance of this.pool) {
      await this.closeInstance(instance);
    }
    
    this.pool = [];
    this.activeInstances.clear();
    this.isInitialized = false;
    
    this.logger.info('Browser Instance Pool cleanup completed');
  }

  getPoolStats() {
    const available = this.pool.filter(item => item.isAvailable).length;
    const active = this.activeInstances.size;
    const total = this.pool.length;
    
    return {
      available,
      active,
      total,
      maxSize: this.maxPoolSize,
      minSize: this.minPoolSize
    };
  }

  // Load balance by selecting the optimal instance based on criteria
  async selectOptimalInstance(profile = null) {
    // For now, we'll use a simple selection strategy
    // In the future, this could be enhanced with more sophisticated load balancing
    
    // Prefer instances that were recently used with the same profile
    if (profile) {
      const profileInstances = this.pool.filter(item => 
        item.isAvailable && item.profile?.id === profile.id
      );
      
      if (profileInstances.length > 0) {
        return profileInstances[0];
      }
    }
    
    // Otherwise, select the least recently used available instance
    const availableInstances = this.pool.filter(item => item.isAvailable);
    
    if (availableInstances.length > 0) {
      availableInstances.sort((a, b) => a.lastUsed - b.lastUsed);
      return availableInstances[0];
    }
    
    return null;
  }
}

module.exports = BrowserInstancePool;