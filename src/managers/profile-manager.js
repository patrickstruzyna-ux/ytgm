const puppeteer = require('puppeteer-extra');
const StealthPlugin = require('puppeteer-extra-plugin-stealth');
const fs = require('fs-extra');
const path = require('path');
const crypto = require('crypto');

// Configure stealth plugin
puppeteer.use(StealthPlugin());

class BrowserProfileManager {
  constructor(config, logger) {
    this.config = config;
    this.logger = logger;
    this.profiles = new Map();
    this.activeBrowsers = new Map();
    this.profilePath = config.browser.profilePath;
  }

  async initialize() {
    await fs.ensureDir(this.profilePath);
    await this.loadExistingProfiles();
    this.logger.info('Browser Profile Manager initialized');
  }

  async loadExistingProfiles() {
    try {
      const profileDirs = await fs.readdir(this.profilePath);
      
      for (const profileDir of profileDirs) {
        const profileDataPath = path.join(this.profilePath, profileDir, 'profile.json');
        
        if (await fs.pathExists(profileDataPath)) {
          const profileData = await fs.readJson(profileDataPath);
          this.profiles.set(profileData.id, profileData);
        }
      }

      this.logger.info(`Loaded ${this.profiles.size} existing profiles`);
    } catch (error) {
      this.logger.error('Failed to load existing profiles:', error);
    }
  }

  async createProfile() {
    const profileId = this.generateProfileId();
    const profileDir = path.join(this.profilePath, profileId);
    
    await fs.ensureDir(profileDir);

    const profile = {
      id: profileId,
      createdAt: new Date(),
      lastUsed: new Date(),
      ageInDays: 0,
      userAgent: this.getRandomUserAgent(),
      viewport: this.getRandomViewport(),
      timezone: this.getRandomTimezone(),
      locale: this.getRandomLocale(),
      activities: [],
      trustScore: 0,
      isAged: false,
      path: profileDir
    };

    await this.saveProfile(profile);
    this.profiles.set(profileId, profile);

    this.logger.info(`Created new browser profile: ${profileId}`);
    return profile;
  }

  // Get profile with method-specific aging consideration
  async getAgedProfile(method = null) {
    // Get profiles that are aged enough
    const agedProfiles = Array.from(this.profiles.values()).filter(profile => {
      const ageInMs = Date.now() - new Date(profile.createdAt).getTime();
      const ageInDays = ageInMs / (1000 * 60 * 60 * 24);
      return ageInDays >= this.config.profileAgingDays && profile.isAged;
    });

    if (agedProfiles.length === 0) {
      this.logger.warn('No aged profiles available, creating and aging new profile');
      const newProfile = await this.createProfile();
      await this.ageProfile(newProfile);
      return newProfile;
    }

    // If a specific method is requested, prioritize profiles with method-specific aging
    if (method) {
      const methodAgedProfiles = agedProfiles.filter(profile => 
        profile.methodAging && 
        profile.methodAging[method] && 
        (Date.now() - new Date(profile.methodAging[method].lastAged).getTime()) < (7 * 24 * 60 * 60 * 1000) // Within last 7 days
      );
      
      if (methodAgedProfiles.length > 0) {
        // Select least recently used method-aged profile
        const selectedProfile = methodAgedProfiles.sort((a, b) => 
          new Date(a.methodAging[method].lastAged) - new Date(b.methodAging[method].lastAged)
        )[0];
        
        selectedProfile.lastUsed = new Date();
        await this.saveProfile(selectedProfile);
        
        this.logger.info(`Selected method-aged profile: ${selectedProfile.id} for ${method}`);
        return selectedProfile;
      }
    }

    // Select least recently used aged profile
    const selectedProfile = agedProfiles.sort((a, b) => 
      new Date(a.lastUsed) - new Date(b.lastUsed)
    )[0];

    selectedProfile.lastUsed = new Date();
    await this.saveProfile(selectedProfile);

    this.logger.info(`Selected aged profile: ${selectedProfile.id} (${this.getProfileAge(selectedProfile)} days old)`);
    return selectedProfile;
  

  async ageProfile(profile) {
    this.logger.info(`Starting profile aging for: ${profile.id}`);
    
    try {
      const browser = await this.launchBrowser(profile);
      
      // Perform trust-building activities
      await this.performTrustBuildingActivities(browser, profile);
      
      // Mark profile as aged
      profile.isAged = true;
      profile.trustScore = this.calculateTrustScore(profile);
      await this.saveProfile(profile);

      await browser.close();
      
      this.logger.profileAging(profile.id, this.getProfileAge(profile));
      
    } catch (error) {
      this.logger.error(`Profile aging failed for ${profile.id}:`, error);
      throw error;
    }
  }

  async performTrustBuildingActivities(browser, profile) {
    const page = await browser.newPage();
    
    try {
      // Configure page for stealth
      await this.configurePage(page, profile);

      // Perform Google searches
      await this.performGoogleSearches(page, profile);
      
      // Watch YouTube videos
      await this.watchYouTubeVideos(page, profile);
      
      // Use Google Maps
      await this.useGoogleMaps(page, profile);
      
      // Read news articles
      await this.readNewsArticles(page, profile);
      
      // Browse Google services
      await this.browseGoogleServices(page, profile);
      
      // Enhanced activities for better profile aging
      await this.performEnhancedTrustBuildingActivities(page, profile);

    } finally {
      await page.close();
    }
  }

  // Enhanced trust building activities for better profile aging
  async performEnhancedTrustBuildingActivities(page, profile) {
    try {
      // Visit Gmail (without signing in)
      await page.goto('https://mail.google.com', { waitUntil: 'networkidle2' });
      await this.humanDelay(3000, 6000);
      
      // Visit Google Drive and interact
      await page.goto('https://drive.google.com', { waitUntil: 'networkidle2' });
      await this.humanDelay(2000, 4000);
      
      // Try to create a folder to simulate user behavior
      try {
        await page.click('[aria-label="New"]');
        await this.humanDelay(1000, 2000);
      } catch (e) {
        // Ignore if element not found
      }
      
      profile.activities.push({
        type: 'enhanced_drive_interaction',
        timestamp: new Date()
      });
      
      // Visit Google Photos
      await page.goto('https://photos.google.com', { waitUntil: 'networkidle2' });
      await this.humanDelay(3000, 5000);
      
      profile.activities.push({
        type: 'enhanced_photos_browse',
        timestamp: new Date()
      });
      
      // Visit Google Calendar
      await page.goto('https://calendar.google.com', { waitUntil: 'networkidle2' });
      await this.humanDelay(2000, 4000);
      
      profile.activities.push({
        type: 'enhanced_calendar_browse',
        timestamp: new Date()
      });
      
      // Visit Google Meet
      await page.goto('https://meet.google.com', { waitUntil: 'networkidle2' });
      await this.humanDelay(2000, 3000);
      
      profile.activities.push({
        type: 'enhanced_meet_browse',
        timestamp: new Date()
      });
      
    } catch (error) {
      this.logger.debug(`Enhanced trust building error: ${error.message}`);
    }
  }

  // Perform method-specific aging activities for longer aging periods
  async performMethodSpecificAging(profile, method) {
    this.logger.info(`Performing method-specific aging for ${method} on profile ${profile.id}`);
    
    try {
      const browser = await this.launchBrowser(profile);
      const page = await browser.newPage();
      
      try {
        // Configure page for stealth
        await this.configurePage(page, profile);
        
        // Perform method-specific activities
        switch (method) {
          case 'youtube_channel_creation':
            await this.performYouTubeChannelAging(page, profile);
            break;
          case 'google_drive_access':
            await this.performDriveAccessAging(page, profile);
            break;
          case 'direct_signup_aged_profile':
            await this.performDirectSignupAging(page, profile);
            break;
          case 'google_photos_access':
            await this.performPhotosAccessAging(page, profile);
            break;
          default:
            // Perform general trust building activities
            await this.performTrustBuildingActivities(browser, profile);
        }
        
        // Update profile with method-specific aging info
        profile.methodAging = profile.methodAging || {};
        profile.methodAging[method] = {
          lastAged: new Date(),
          activitiesCount: (profile.methodAging[method]?.activitiesCount || 0) + 1
        };
        
        await this.saveProfile(profile);
        
      } finally {
        await page.close();
        await browser.close();
      }
      
    } catch (error) {
      this.logger.error(`Method-specific aging failed for ${method}:`, error);
      throw error;
    }
  }

  // YouTube channel creation specific aging
  async performYouTubeChannelAging(page, profile) {
    try {
      // Navigate to YouTube
      await page.goto('https://www.youtube.com', { waitUntil: 'networkidle2' });
      await this.humanDelay(2000, 4000);
      
      // Accept cookies if needed
      try {
        await page.click('[aria-label="Accept all"]', { timeout: 3000 });
        await this.humanDelay(1000, 2000);
      } catch (e) {
        // Cookie banner might not be present
      }
      
      // Browse trending videos
      await page.goto('https://www.youtube.com/feed/trending', { waitUntil: 'networkidle2' });
      await this.humanDelay(3000, 6000);
      
      // Watch a few videos
      const videoLinks = await page.$$('#video-title');
      if (videoLinks.length > 0) {
        const videosToWatch = Math.min(3, videoLinks.length);
        for (let i = 0; i < videosToWatch; i++) {
          try {
            const randomVideo = videoLinks[Math.floor(Math.random() * Math.min(videoLinks.length, 10))];
            await randomVideo.click();
            await page.waitForNavigation({ waitUntil: 'networkidle2' });
            
            // Watch for 1-2 minutes
            await this.humanDelay(60000, 120000);
            
            // Go back to trending
            await page.goBack();
            await this.humanDelay(2000, 4000);
          } catch (error) {
            this.logger.debug(`YouTube video watching error: ${error.message}`);
            break;
          }
        }
      }
      
      profile.activities.push({
        type: 'youtube_channel_aging',
        timestamp: new Date()
      });
      
    } catch (error) {
      this.logger.debug(`YouTube channel aging error: ${error.message}`);
    }
  }

  // Google Drive access specific aging
  async performDriveAccessAging(page, profile) {
    try {
      // Navigate to Google Drive
      await page.goto('https://drive.google.com', { waitUntil: 'networkidle2' });
      await this.humanDelay(2000, 4000);
      
      // Browse files and folders
      await this.humanDelay(3000, 5000);
      
      // Try to create a folder to simulate user behavior
      try {
        await page.click('[aria-label="New"]');
        await this.humanDelay(1000, 2000);
      } catch (e) {
        // Ignore if element not found
      }
      
      profile.activities.push({
        type: 'drive_access_aging',
        timestamp: new Date()
      });
      
    } catch (error) {
      this.logger.debug(`Drive access aging error: ${error.message}`);
    }
  }

  // Direct signup aged profile specific aging
  async performDirectSignupAging(page, profile) {
    try {
      // Navigate to Google Accounts
      await page.goto('https://accounts.google.com', { waitUntil: 'networkidle2' });
      await this.humanDelay(2000, 4000);
      
      // Browse account settings
      await this.humanDelay(3000, 5000);
      
      profile.activities.push({
        type: 'direct_signup_aging',
        timestamp: new Date()
      });
      
    } catch (error) {
      this.logger.debug(`Direct signup aging error: ${error.message}`);
    }
  }

  // Google Photos access specific aging
  async performPhotosAccessAging(page, profile) {
    try {
      // Navigate to Google Photos
      await page.goto('https://photos.google.com', { waitUntil: 'networkidle2' });
      await this.humanDelay(2000, 4000);
      
      // Browse photos
      await this.humanDelay(3000, 5000);
      
      profile.activities.push({
        type: 'photos_access_aging',
        timestamp: new Date()
      });
      
    } catch (error) {
      this.logger.debug(`Photos access aging error: ${error.message}`);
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

    // Add request interception for additional stealth
    await page.setRequestInterception(true);
    page.on('request', (request) => {
      // Block tracking and analytics
      const blockedDomains = [
        'google-analytics.com',
        'googletagmanager.com',
        'doubleclick.net',
        'facebook.com/tr'
      ];
      
      if (blockedDomains.some(domain => request.url().includes(domain))) {
        request.abort();
      } else {
        request.continue();
      }
    });
  }

  async performGoogleSearches(page, profile) {
    const searches = this.generateSearchQueries();
    
    for (let i = 0; i < 10; i++) {
      try {
        const query = searches[Math.floor(Math.random() * searches.length)];
        
        await page.goto('https://www.google.com', { waitUntil: 'networkidle2' });
        await this.humanDelay();

        // Accept cookies if needed
        try {
          await page.click('[aria-label="Accept all"]', { timeout: 3000 });
        } catch (e) {
          // Cookie banner might not be present
        }

        // Type search query with human-like behavior
        await page.type('input[name="q"]', query, { delay: this.getRandomTypingDelay() });
        await this.humanDelay();
        
        await page.keyboard.press('Enter');
        await page.waitForNavigation({ waitUntil: 'networkidle2' });
        await this.humanDelay(2000, 5000);

        // Click on a random result sometimes
        if (Math.random() > 0.7) {
          const links = await page.$$('h3');
          if (links.length > 0) {
            const randomLink = links[Math.floor(Math.random() * Math.min(links.length, 3))];
            await randomLink.click();
            await page.waitForNavigation({ waitUntil: 'networkidle2' });
            await this.humanDelay(3000, 8000);
          }
        }

        profile.activities.push({
          type: 'search',
          query: query,
          timestamp: new Date()
        });

      } catch (error) {
        this.logger.debug(`Search activity error: ${error.message}`);
        continue;
      }
    }
  }

  async watchYouTubeVideos(page, profile) {
    try {
      await page.goto('https://www.youtube.com', { waitUntil: 'networkidle2' });
      await this.humanDelay();

      // Accept cookies
      try {
        await page.click('[aria-label="Accept all"]', { timeout: 3000 });
        await this.humanDelay();
      } catch (e) {
        // Continue if no cookie banner
      }

      // Click on trending videos
      for (let i = 0; i < 3; i++) {
        try {
          const videoLinks = await page.$$('#video-title');
          if (videoLinks.length > 0) {
            const randomVideo = videoLinks[Math.floor(Math.random() * Math.min(videoLinks.length, 10))];
            await randomVideo.click();
            await page.waitForNavigation({ waitUntil: 'networkidle2' });
            
            // Watch for 30-60 seconds
            await this.humanDelay(30000, 60000);
            
            // Go back to YouTube home
            await page.goto('https://www.youtube.com', { waitUntil: 'networkidle2' });
            await this.humanDelay();
          }
          
          profile.activities.push({
            type: 'video_watch',
            platform: 'youtube',
            timestamp: new Date()
          });
          
        } catch (error) {
          this.logger.debug(`YouTube activity error: ${error.message}`);
          break;
        }
      }
    } catch (error) {
      this.logger.debug(`YouTube access error: ${error.message}`);
    }
  }

  async useGoogleMaps(page, profile) {
    const locations = ['New York', 'London', 'Tokyo', 'Paris', 'Sydney'];
    
    try {
      await page.goto('https://maps.google.com', { waitUntil: 'networkidle2' });
      await this.humanDelay();

      for (let i = 0; i < 3; i++) {
        const location = locations[Math.floor(Math.random() * locations.length)];
        
        try {
          await page.click('#searchboxinput');
          await page.keyboard.selectAll();
          await page.type('#searchboxinput', location, { delay: this.getRandomTypingDelay() });
          await this.humanDelay();
          await page.keyboard.press('Enter');
          await this.humanDelay(3000, 5000);
          
          profile.activities.push({
            type: 'maps_search',
            location: location,
            timestamp: new Date()
          });
          
        } catch (error) {
          this.logger.debug(`Maps activity error: ${error.message}`);
          break;
        }
      }
    } catch (error) {
      this.logger.debug(`Google Maps access error: ${error.message}`);
    }
  }

  async readNewsArticles(page, profile) {
    try {
      await page.goto('https://news.google.com', { waitUntil: 'networkidle2' });
      await this.humanDelay();

      for (let i = 0; i < 3; i++) {
        try {
          const articles = await page.$$('article a');
          if (articles.length > 0) {
            const randomArticle = articles[Math.floor(Math.random() * Math.min(articles.length, 10))];
            await randomArticle.click();
            await page.waitForNavigation({ waitUntil: 'networkidle2' });
            
            // Read for 1-2 minutes
            await this.humanDelay(60000, 120000);
            
            // Go back
            await page.goBack();
            await this.humanDelay();
          }
          
          profile.activities.push({
            type: 'news_read',
            timestamp: new Date()
          });
          
        } catch (error) {
          this.logger.debug(`News reading error: ${error.message}`);
          break;
        }
      }
    } catch (error) {
      this.logger.debug(`Google News access error: ${error.message}`);
    }
  }

  async browseGoogleServices(page, profile) {
    const services = [
      'https://drive.google.com',
      'https://photos.google.com',
      'https://calendar.google.com'
    ];

    for (const service of services) {
      try {
        await page.goto(service, { waitUntil: 'networkidle2' });
        await this.humanDelay(5000, 10000);
        
        profile.activities.push({
          type: 'service_browse',
          service: service,
          timestamp: new Date()
        });
        
      } catch (error) {
        this.logger.debug(`Service browsing error for ${service}: ${error.message}`);
      }
    }
  }

  async launchBrowser(profile) {
    const browserOptions = {
      headless: this.config.browser.headless,
      userDataDir: profile.path,
      args: [
        '--no-sandbox',
        '--disable-setuid-sandbox',
        '--disable-dev-shm-usage',
        '--disable-accelerated-2d-canvas',
        '--no-first-run',
        '--no-zygote',
        '--disable-gpu',
        '--disable-features=VizDisplayCompositor',
        `--user-agent=${profile.userAgent}`
      ]
    };

    const browser = await puppeteer.launch(browserOptions);
    this.activeBrowsers.set(profile.id, browser);
    
    return browser;
  }

  // Helper methods
  generateProfileId() {
    return crypto.randomBytes(16).toString('hex');
  }

  getRandomUserAgent() {
    return this.config.browser.userAgents[
      Math.floor(Math.random() * this.config.browser.userAgents.length)
    ];
  }

  getRandomViewport() {
    const viewports = [
      { width: 1920, height: 1080 },
      { width: 1366, height: 768 },
      { width: 1536, height: 864 },
      { width: 1440, height: 900 },
      { width: 1280, height: 720 }
    ];
    return viewports[Math.floor(Math.random() * viewports.length)];
  }

  getRandomTimezone() {
    const timezones = [
      'America/New_York',
      'America/Los_Angeles',
      'Europe/London',
      'Europe/Berlin',
      'Asia/Tokyo',
      'Australia/Sydney'
    ];
    return timezones[Math.floor(Math.random() * timezones.length)];
  }

  getRandomLocale() {
    const locales = [
      'en-US,en;q=0.9',
      'en-GB,en;q=0.9',
      'en-CA,en;q=0.9',
      'en-AU,en;q=0.9'
    ];
    return locales[Math.floor(Math.random() * locales.length)];
  }

  generateSearchQueries() {
    return [
      'weather today',
      'news headlines',
      'best restaurants nearby',
      'movie times',
      'how to cook pasta',
      'travel destinations 2024',
      'technology news',
      'sports scores',
      'stock market today',
      'local events',
      'healthy recipes',
      'workout routines',
      'book reviews',
      'music streaming',
      'online shopping deals'
    ];
  }

  getRandomTypingDelay() {
    return Math.random() * (this.config.antiDetection.maxTypingDelay - this.config.antiDetection.minTypingDelay) + this.config.antiDetection.minTypingDelay;
  }

  async humanDelay(min = 1000, max = 3000) {
    const delay = Math.random() * (max - min) + min;
    await new Promise(resolve => setTimeout(resolve, delay));
  }

  calculateTrustScore(profile) {
    let score = 0;
    score += Math.min(profile.activities.length * 2, 100);
    score += Math.min(this.getProfileAge(profile) * 10, 100);
    return Math.min(score, 100);
  }

  getProfileAge(profile) {
    const ageInMs = Date.now() - new Date(profile.createdAt).getTime();
    return Math.floor(ageInMs / (1000 * 60 * 60 * 24));
  }

  // Get profile by ID
  getProfile(profileId) {
    return this.profiles.get(profileId);
  }

  // Develop activity pattern matching for target services
  matchActivityPattern(profile, targetService) {
    if (!profile.activities || profile.activities.length === 0) {
      return 0; // No activities to match
    }

    // Define patterns for different target services
    const servicePatterns = {
      'gmail': ['gmail', 'email', 'mail', 'account', 'google account'],
      'youtube': ['youtube', 'video', 'channel', 'watch', 'subscribe'],
      'drive': ['drive', 'file', 'document', 'folder', 'storage'],
      'photos': ['photo', 'image', 'album', 'gallery', 'upload'],
      'calendar': ['calendar', 'event', 'schedule', 'meeting', 'appointment'],
      'meet': ['meet', 'video call', 'conference', 'hangout']
    };

    const targetPatterns = servicePatterns[targetService.toLowerCase()] || [];
    if (targetPatterns.length === 0) {
      return 0; // No patterns defined for this service
    }

    // Count matching activities
    let matchCount = 0;
    for (const activity of profile.activities) {
      const activityType = activity.type.toLowerCase();
      for (const pattern of targetPatterns) {
        if (activityType.includes(pattern)) {
          matchCount++;
          break;
        }
      }
    }

    // Calculate match score (0-1)
    const matchScore = profile.activities.length > 0 ? 
      matchCount / profile.activities.length : 0;
    
    return matchScore;
  }

  // Get optimal profile for a specific target service based on activity patterns
  async getOptimalProfileForService(targetService) {
    const profiles = Array.from(this.profiles.values());
    
    // Filter for aged profiles
    const agedProfiles = profiles.filter(profile => {
      const ageInDays = this.getProfileAge(profile);
      return ageInDays >= this.config.profileAgingDays && profile.isAged;
    });
    
    if (agedProfiles.length === 0) {
      this.logger.warn('No aged profiles available, creating new profile');
      const newProfile = await this.createProfile();
      await this.ageProfile(newProfile);
      return newProfile;
    }
    
    // Score profiles based on activity pattern matching
    const scoredProfiles = agedProfiles.map(profile => ({
      profile,
      matchScore: this.matchActivityPattern(profile, targetService),
      health: this.calculateProfileHealth(profile)
    }));
    
    // Sort by match score and health
    scoredProfiles.sort((a, b) => {
      // Primary sort by match score
      if (b.matchScore !== a.matchScore) {
        return b.matchScore - a.matchScore;
      }
      // Secondary sort by health
      return b.health - a.health;
    });
    
    // Select the best profile
    const selected = scoredProfiles[0].profile;
    selected.lastUsed = new Date();
    await this.saveProfile(selected);
    
    this.logger.info(`Selected optimal profile for ${targetService}: ${selected.id} (match: ${scoredProfiles[0].matchScore.toFixed(2)}, health: ${scoredProfiles[0].health.toFixed(2)})`);
    return selected;
  }

  async saveProfile(profile) {
    const profilePath = path.join(profile.path, 'profile.json');
    await fs.writeJson(profilePath, profile, { spaces: 2 });
  }

  // Track account creation results for performance analysis
  trackAccountCreationResult(profileId, method, success, duration, errorType = null) {
    const profile = this.profiles.get(profileId);
    
    if (!profile) {
      this.logger.warn(`Profile ${profileId} not found for tracking`);
      return;
    }

    // Initialize tracking data if needed
    if (!profile.performance) {
      profile.performance = {
        successRates: {},
        averageDurations: {},
        errorPatterns: {},
        lastUsed: null
      };
    }
    
    // Track success rates by method
    profile.performance.successRates[method] = 
      profile.performance.successRates[method] || { success: 0, total: 0 };
    profile.performance.successRates[method].total++;
    if (success) profile.performance.successRates[method].success++;
    
    // Track average durations
    profile.performance.averageDurations[method] = 
      this.updateMovingAverage(
        profile.performance.averageDurations[method], 
        duration
      );
    
    // Track error patterns
    if (!success && errorType) {
      profile.performance.errorPatterns[errorType] = 
        (profile.performance.errorPatterns[errorType] || 0) + 1;
    }
    
    // Update last used timestamp
    profile.performance.lastUsed = Date.now();
    
    // Save updated profile
    this.saveProfile(profile);
  }
  
  // Calculate moving average for performance metrics
  updateMovingAverage(currentAverage, newValue, alpha = 0.2) {
    if (currentAverage === undefined) {
      return newValue;
    }
    return alpha * newValue + (1 - alpha) * currentAverage;
  }
  
  // Calculate profile health score
  calculateProfileHealth(profile) {
    if (!profile.performance) return 0.5; // Default middle score
    
    let score = 0;
    let weightSum = 0;
    
    // Success rate component (weight: 0.5)
    const totalAttempts = Object.values(profile.performance.successRates)
      .reduce((sum, rates) => sum + rates.total, 0);
    
    if (totalAttempts > 0) {
      const totalSuccesses = Object.values(profile.performance.successRates)
        .reduce((sum, rates) => sum + rates.success, 0);
      
      const successRate = totalSuccesses / totalAttempts;
      score += successRate * 0.5;
      weightSum += 0.5;
    }
    
    // Recency component (weight: 0.3)
    const ageInDays = this.getProfileAge(profile);
    if (ageInDays <= 30) { // Profiles aged 1-30 days are optimal
      const recencyScore = Math.max(0, 1 - (ageInDays / 30));
      score += recencyScore * 0.3;
      weightSum += 0.3;
    }
    
    // Error pattern component (weight: 0.2)
    const errorCount = Object.values(profile.performance.errorPatterns || {})
      .reduce((sum, count) => sum + count, 0);
    
    if (errorCount > 0) {
      // Lower score for profiles with many errors
      const errorPenalty = Math.min(1, errorCount / 20); // Cap at 20 errors
      score += (1 - errorPenalty) * 0.2;
      weightSum += 0.2;
    } else if (totalAttempts > 0) {
      // Bonus for profiles with no errors
      score += 0.2;
      weightSum += 0.2;
    }
    
    return weightSum > 0 ? score / weightSum : 0.5;
  }

  // Assess detection risk for a profile
  assessDetectionRisk(profile) {
    if (!profile.performance) return 0.5; // Default middle risk
    
    let riskScore = 0;
    let weightSum = 0;
    
    // High error rate indicates potential detection (weight: 0.4)
    const totalAttempts = Object.values(profile.performance.successRates)
      .reduce((sum, rates) => sum + rates.total, 0);
    
    if (totalAttempts > 0) {
      const errorCount = Object.values(profile.performance.errorPatterns || {})
        .reduce((sum, count) => sum + count, 0);
      
      const errorRate = errorCount / totalAttempts;
      riskScore += errorRate * 0.4;
      weightSum += 0.4;
    }
    
    // Repeated use of same methods may increase risk (weight: 0.3)
    const methodUsage = Object.values(profile.performance.successRates || {})
      .map(rates => rates.total)
      .sort((a, b) => b - a);
    
    if (methodUsage.length > 1) {
      const dominantMethodUsage = methodUsage[0] || 0;
      const totalMethodUsage = methodUsage.reduce((sum, count) => sum + count, 0);
      
      if (totalMethodUsage > 0) {
        const methodConcentration = dominantMethodUsage / totalMethodUsage;
        riskScore += methodConcentration * 0.3;
        weightSum += 0.3;
      }
    }
    
    // Recent failures increase risk (weight: 0.3)
    const recentFailures = this.countRecentFailures(profile, 24); // Last 24 hours
    if (recentFailures > 0) {
      // Normalize to reasonable range
      const normalizedFailures = Math.min(1, recentFailures / 10);
      riskScore += normalizedFailures * 0.3;
      weightSum += 0.3;
    }
    
    return weightSum > 0 ? riskScore / weightSum : 0.5;
  }

  // Count recent failures for a profile
  countRecentFailures(profile, hoursAgo) {
    if (!profile.performance || !profile.performance.lastUsed) return 0;
    
    const cutoffTime = Date.now() - (hoursAgo * 60 * 60 * 1000);
    let failureCount = 0;
    
    // This would require storing timestamps for each attempt
    // For now, we'll use a simplified approach based on lastUsed time
    if (profile.performance.lastUsed < cutoffTime) {
      // If profile hasn't been used recently, assume no recent failures
      return 0;
    }
    
    // Count failures from error patterns as a proxy
    failureCount = Object.values(profile.performance.errorPatterns || {})
      .reduce((sum, count) => sum + count, 0);
    
    return failureCount;
  }

  // Select the best profile based on health and method success rates
  async getOptimalProfile(method = null) {
    const profiles = Array.from(this.profiles.values());
    
    // Filter for aged profiles
    const agedProfiles = profiles.filter(profile => {
      const ageInDays = this.getProfileAge(profile);
      return ageInDays >= this.config.profileAgingDays && profile.isAged;
    });
    
    if (agedProfiles.length === 0) {
      this.logger.warn('No aged profiles available, creating new profile');
      const newProfile = await this.createProfile();
      await this.ageProfile(newProfile);
      return newProfile;
    }
    
    // Score profiles
    const scoredProfiles = agedProfiles.map(profile => ({
      profile,
      health: this.calculateProfileHealth(profile),
      methodSuccessRate: method ? 
        (profile.performance?.successRates[method]?.success || 0) / 
        (profile.performance?.successRates[method]?.total || 1) : 0
    }));
    
    // Sort by health score and method success rate
    scoredProfiles.sort((a, b) => {
      // If method is specified, prioritize method success rate
      if (method) {
        const methodDiff = b.methodSuccessRate - a.methodSuccessRate;
        if (Math.abs(methodDiff) > 0.1) return methodDiff;
      }
      // Otherwise, use overall health
      return b.health - a.health;
    });
    
    // Select the best profile
    const selected = scoredProfiles[0].profile;
    selected.lastUsed = new Date();
    await this.saveProfile(selected);
    
    this.logger.info(`Selected optimal profile: ${selected.id} (health: ${scoredProfiles[0].health.toFixed(2)})`);
    return selected;
  }

  // Automatically retire profiles based on performance metrics
  async autoRetireProfiles() {
    const profiles = Array.from(this.profiles.values());
    const now = Date.now();
    const retirementThreshold = this.config.profileRetirementThreshold || 0.3; // Default 30% health threshold
    const maxAgeDays = this.config.profileMaxAgeDays || 90; // Default 90 days max age
    
    for (const profile of profiles) {
      const health = this.calculateProfileHealth(profile);
      const ageInDays = this.getProfileAge(profile);
      
      // Retire profiles that are too old
      if (ageInDays > maxAgeDays) {
        this.logger.info(`Retiring profile ${profile.id} due to age (${ageInDays} days)`);
        await this.retireProfile(profile.id);
        continue;
      }
      
      // Retire profiles with poor health
      if (health < retirementThreshold) {
        // Check if profile has sufficient activity to make this determination
        const totalAttempts = Object.values(profile.performance?.successRates || {})
          .reduce((sum, rates) => sum + rates.total, 0);
        
        // Only retire if profile has enough attempts to be statistically significant
        if (totalAttempts >= (this.config.profileMinAttemptsForRetirement || 10)) {
          this.logger.info(`Retiring profile ${profile.id} due to poor health (score: ${health.toFixed(2)})`);
          await this.retireProfile(profile.id);
        }
      }
    }
  }

  // Retire a profile (mark as retired and stop using it)
  async retireProfile(profileId) {
    const profile = this.profiles.get(profileId);
    if (!profile) {
      this.logger.warn(`Profile ${profileId} not found for retirement`);
      return;
    }
    
    profile.retired = true;
    profile.retiredAt = new Date();
    await this.saveProfile(profile);
    
    // Remove from active profiles map
    this.profiles.delete(profileId);
    
    this.logger.info(`Profile ${profileId} has been retired`);
  }

  async cleanup() {
    // Close all active browsers
    for (const [profileId, browser] of this.activeBrowsers) {
      try {
        await browser.close();
      } catch (error) {
        this.logger.error(`Failed to close browser for profile ${profileId}:`, error);
      }
    }
    this.activeBrowsers.clear();
    this.logger.info('Browser Profile Manager cleanup completed');
  }
}

module.exports = BrowserProfileManager;