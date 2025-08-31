const { expect } = require('chai');
const BrowserProfileManager = require('../src/managers/profile-manager');

describe('Profile Health Scoring Tests', function() {
  let profileManager;
  let mockConfig;
  let mockLogger;

  beforeEach(function() {
    mockConfig = {
      profileAgingDays: 3,
      profileRetirementThreshold: 0.3,
      profileMaxAgeDays: 90
    };
    
    mockLogger = {
      info: () => {},
      warn: () => {},
      error: () => {},
      debug: () => {}
    };
    
    profileManager = new BrowserProfileManager(mockConfig, mockLogger);
  });

  describe('calculateProfileHealth', function() {
    it('should return default score for profile without performance data', function() {
      const profile = {
        id: 'test-profile-1',
        createdAt: new Date(Date.now() - 86400000 * 5), // 5 days old
        isAged: true
      };
      
      const health = profileManager.calculateProfileHealth(profile);
      expect(health).to.equal(0.5); // Default score
    });

    it('should calculate health based on success rates', function() {
      const profile = {
        id: 'test-profile-2',
        createdAt: new Date(Date.now() - 86400000 * 5), // 5 days old
        isAged: true,
        performance: {
          successRates: {
            'youtube_channel_creation': { success: 8, total: 10 },
            'google_drive_access': { success: 6, total: 10 }
          }
        }
      };
      
      const health = profileManager.calculateProfileHealth(profile);
      // Expected calculation:
      // Success rate component: (8+6)/(10+10) * 0.5 = 0.35
      // Recency component: max(0, 1 - (5/30)) * 0.3 = 0.25
      // Error pattern component: No errors, so 0.2 bonus
      // Weighted average: (0.35 + 0.25 + 0.2) / (0.5 + 0.3 + 0.2) = 0.8
      expect(health).to.be.closeTo(0.8, 0.05);
    });

    it('should penalize profiles with high error rates', function() {
      const profile = {
        id: 'test-profile-3',
        createdAt: new Date(Date.now() - 86400000 * 5), // 5 days old
        isAged: true,
        performance: {
          successRates: {
            'youtube_channel_creation': { success: 2, total: 10 },
            'google_drive_access': { success: 3, total: 10 }
          },
          errorPatterns: {
            'captcha_required': 5,
            'rate_limit': 3
          }
        }
      };
      
      const health = profileManager.calculateProfileHealth(profile);
      // Expected to be lower due to poor success rate and high error count
      expect(health).to.be.below(0.5);
    });

    it('should favor recently aged profiles', function() {
      const recentProfile = {
        id: 'test-profile-4',
        createdAt: new Date(Date.now() - 86400000 * 2), // 2 days old
        isAged: true,
        performance: {
          successRates: {
            'youtube_channel_creation': { success: 8, total: 10 }
          }
        }
      };
      
      const oldProfile = {
        id: 'test-profile-5',
        createdAt: new Date(Date.now() - 86400000 * 45), // 45 days old
        isAged: true,
        performance: {
          successRates: {
            'youtube_channel_creation': { success: 8, total: 10 }
          }
        }
      };
      
      const recentHealth = profileManager.calculateProfileHealth(recentProfile);
      const oldHealth = profileManager.calculateProfileHealth(oldProfile);
      
      // Recent profile should have higher recency score
      expect(recentHealth).to.be.above(oldHealth);
    });
  });

  describe('assessDetectionRisk', function() {
    it('should return default risk for profile without performance data', function() {
      const profile = {
        id: 'test-profile-6',
        createdAt: new Date(Date.now() - 86400000 * 5), // 5 days old
        isAged: true
      };
      
      const risk = profileManager.assessDetectionRisk(profile);
      expect(risk).to.equal(0.5); // Default risk
    });

    it('should calculate risk based on error rates', function() {
      const profile = {
        id: 'test-profile-7',
        createdAt: new Date(Date.now() - 86400000 * 5), // 5 days old
        isAged: true,
        performance: {
          successRates: {
            'youtube_channel_creation': { success: 5, total: 20 }
          },
          errorPatterns: {
            'captcha_required': 8,
            'rate_limit': 4
          }
        }
      };
      
      const risk = profileManager.assessDetectionRisk(profile);
      // High error rate should result in higher risk score
      expect(risk).to.be.above(0.5);
    });

    it('should identify risk from method concentration', function() {
      const profile = {
        id: 'test-profile-8',
        createdAt: new Date(Date.now() - 86400000 * 5), // 5 days old
        isAged: true,
        performance: {
          successRates: {
            'youtube_channel_creation': { success: 15, total: 20 }, // Dominant method
            'google_drive_access': { success: 2, total: 20 },
            'direct_signup_aged_profile': { success: 3, total: 20 }
          }
        }
      };
      
      const risk = profileManager.assessDetectionRisk(profile);
      // High concentration on one method should increase risk
      expect(risk).to.be.above(0.5);
    });
  });

  describe('matchActivityPattern', function() {
    it('should match activity patterns for target services', function() {
      const profile = {
        id: 'test-profile-9',
        createdAt: new Date(Date.now() - 86400000 * 5), // 5 days old
        isAged: true,
        activities: [
          { type: 'youtube_channel_aging', timestamp: new Date() },
          { type: 'video_watch', timestamp: new Date() },
          { type: 'search', timestamp: new Date() },
          { type: 'gmail_login', timestamp: new Date() }
        ]
      };
      
      const youtubeMatch = profileManager.matchActivityPattern(profile, 'youtube');
      const gmailMatch = profileManager.matchActivityPattern(profile, 'gmail');
      
      // Should have higher match score for YouTube (2/4 activities match)
      expect(youtubeMatch).to.be.closeTo(0.5, 0.1);
      // Should have lower match score for Gmail (1/4 activities match)
      expect(gmailMatch).to.be.closeTo(0.25, 0.1);
    });

    it('should return zero for profiles with no activities', function() {
      const profile = {
        id: 'test-profile-10',
        createdAt: new Date(Date.now() - 86400000 * 5), // 5 days old
        isAged: true,
        activities: []
      };
      
      const match = profileManager.matchActivityPattern(profile, 'youtube');
      expect(match).to.equal(0);
    });
  });
});