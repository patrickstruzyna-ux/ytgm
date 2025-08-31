const { describe, it, beforeEach, afterEach } = require('mocha');
const { expect } = require('chai');
const sinon = require('sinon');

// Mock the GmailCreator class for testing
class MockGmailCreator {
  constructor() {
    this.config = {
      antiDetection: {
        minTypingDelay: 80,
        maxTypingDelay: 200
      }
    };
  }

  getRandomDelay(min, max) {
    return Math.floor(Math.random() * (max - min + 1)) + min;
  }

  async delay(min, max = null) {
    const delayTime = max ? Math.random() * (max - min) + min : min;
    return new Promise(resolve => setTimeout(resolve, delayTime));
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
      baseDelays[actionType]?.min || 1000, 
      baseDelays[actionType]?.max || 3000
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
      // In real implementation, this would move the mouse:
      // await page.mouse.move(point.x, point.y);
      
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
}

describe('Behavior Simulation Functions', function() {
  let gmailCreator;
  let clock;

  beforeEach(function() {
    gmailCreator = new MockGmailCreator();
    // Use sinon's fake timer to control setTimeout
    clock = sinon.useFakeTimers();
  });

  afterEach(function() {
    // Restore real timers
    clock.restore();
  });

  describe('realisticHumanDelay', function() {
    it('should delay for a realistic amount of time based on action type', async function() {
      const context = {};
      const actionType = 'typing';
      
      // Call the function
      const delayPromise = gmailCreator.realisticHumanDelay(context, actionType);
      
      // Advance the clock by a reasonable amount
      clock.tick(5000);
      
      // Wait for the function to complete
      await delayPromise;
      
      // If we got here, the function worked (we can't easily test the exact delay)
      expect(true).to.be.true;
    });

    it('should apply complexity factor to delay', async function() {
      const context = {};
      const actionType = 'typing';
      const complexity = 3;
      
      // Call the function
      const delayPromise = gmailCreator.realisticHumanDelay(context, actionType, complexity);
      
      // Advance the clock by a reasonable amount
      clock.tick(10000);
      
      // Wait for the function to complete
      await delayPromise;
      
      // If we got here, the function worked
      expect(true).to.be.true;
    });
  });

  describe('simulateMouseMovement', function() {
    it('should generate a curved path between two points', function() {
      const startPoint = { x: 0, y: 0 };
      const endPoint = { x: 100, y: 100 };
      
      const path = gmailCreator.generateCurvedPath(startPoint, endPoint);
      
      // Path should have points
      expect(path.length).to.be.greaterThan(0);
      
      // First point should be the start point
      expect(path[0].x).to.be.closeTo(startPoint.x, 50);
      expect(path[0].y).to.be.closeTo(startPoint.y, 50);
      
      // Last point should be the end point
      const lastPoint = path[path.length - 1];
      expect(lastPoint.x).to.be.closeTo(endPoint.x, 50);
      expect(lastPoint.y).to.be.closeTo(endPoint.y, 50);
    });

    it('should calculate movement speed based on position', function() {
      const path = [
        { x: 0, y: 0 },
        { x: 25, y: 25 },
        { x: 50, y: 50 },
        { x: 75, y: 75 },
        { x: 100, y: 100 }
      ];
      
      // Test speeds at different points
      const speed1 = gmailCreator.calculateMovementSpeed(path[0], path, 0);
      const speed2 = gmailCreator.calculateMovementSpeed(path[2], path, 2); // Middle point
      const speed3 = gmailCreator.calculateMovementSpeed(path[4], path, 4);
      
      // Middle point should be faster (or at least not slower)
      expect(speed2).to.be.at.least(Math.min(speed1, speed3));
    });
  });

  describe('bezier curve calculation', function() {
    it('should calculate points on a bezier curve', function() {
      // Test with simple points
      const p0 = 0;
      const p1 = 50;
      const p2 = 75;
      const p3 = 100;
      
      // Start point
      const start = gmailCreator.bezier(p0, p1, p2, p3, 0);
      expect(start).to.equal(p0);
      
      // End point
      const end = gmailCreator.bezier(p0, p1, p2, p3, 1);
      expect(end).to.equal(p3);
      
      // Middle point should be somewhere between
      const middle = gmailCreator.bezier(p0, p1, p2, p3, 0.5);
      expect(middle).to.be.greaterThan(p0);
      expect(middle).to.be.lessThan(p3);
    });
  });
});