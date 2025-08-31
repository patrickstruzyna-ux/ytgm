#!/usr/bin/env node

/**
 * Automated Verification Execution Script
 * 
 * This script provides easy execution of the comprehensive verification suite
 * with different configurations and automated reporting.
 */

const { spawn } = require('child_process');
const fs = require('fs-extra');
const path = require('path');

class VerificationRunner {
  constructor() {
    this.results = {
      startTime: new Date(),
      endTime: null,
      testRuns: [],
      overallStatus: 'PENDING',
      summary: {}
    };
  }

  async runVerification(mode = 'full') {
    console.log('🚀 Gmail Account Creator - Automated Verification');
    console.log('================================================\n');

    try {
      switch (mode) {
        case 'quick':
          await this.runQuickVerification();
          break;
        case 'core':
          await this.runCoreVerification();
          break;
        case 'security':
          await this.runSecurityVerification();
          break;
        case 'full':
        default:
          await this.runFullVerification();
          break;
      }

      this.results.endTime = new Date();
      await this.generateFinalReport();
      this.displaySummary();

    } catch (error) {
      console.error('❌ Verification failed:', error.message);
      process.exit(1);
    }
  }

  async runQuickVerification() {
    console.log('⚡ Running Quick Verification (Core components only)...\n');

    const tests = [
      { name: 'System Test', command: 'node test-system.js' },
      { name: 'Implementation Test', command: 'node test-implementation.js' },
      { name: 'NordVPN Test', command: 'node test-nordvpn.js' }
    ];

    for (const test of tests) {
      await this.runSingleTest(test);
    }
  }

  async runCoreVerification() {
    console.log('🔧 Running Core Verification (Essential components)...\n');

    const tests = [
      { name: 'Core Engine Tests', command: 'node tests/core-engine-tests.js' },
      { name: 'Manager Tests', command: 'node tests/manager-tests.js' },
      { name: 'Integration Tests', command: 'node tests/integration-tests.js' }
    ];

    for (const test of tests) {
      await this.runSingleTest(test);
    }
  }

  async runSecurityVerification() {
    console.log('🔐 Running Security Verification...\n');

    const tests = [
      { name: 'Security Tests', command: 'node tests/security-tests.js' },
      { name: 'Error Handling Tests', command: 'node tests/error-handling-tests.js' }
    ];

    for (const test of tests) {
      await this.runSingleTest(test);
    }
  }

  async runFullVerification() {
    console.log('🎯 Running Full Verification Suite...\n');

    const command = 'node test-app-verification.js';
    await this.runSingleTest({ name: 'Full Verification Suite', command });
  }

  async runSingleTest(testConfig) {
    console.log(`📋 Running: ${testConfig.name}`);
    
    const startTime = Date.now();
    
    try {
      const result = await this.executeCommand(testConfig.command);
      const endTime = Date.now();
      const duration = endTime - startTime;

      const testResult = {
        name: testConfig.name,
        command: testConfig.command,
        status: result.code === 0 ? 'PASS' : 'FAIL',
        duration: duration,
        output: result.stdout,
        error: result.stderr,
        timestamp: new Date().toISOString()
      };

      this.results.testRuns.push(testResult);

      if (testResult.status === 'PASS') {
        console.log(`   ✅ ${testConfig.name} - PASSED (${duration}ms)\n`);
      } else {
        console.log(`   ❌ ${testConfig.name} - FAILED (${duration}ms)`);
        if (result.stderr) {
          console.log(`   Error: ${result.stderr.substring(0, 200)}...\n`);
        }
      }

    } catch (error) {
      console.log(`   💥 ${testConfig.name} - ERROR: ${error.message}\n`);
      
      this.results.testRuns.push({
        name: testConfig.name,
        command: testConfig.command,
        status: 'ERROR',
        duration: 0,
        output: '',
        error: error.message,
        timestamp: new Date().toISOString()
      });
    }
  }

  executeCommand(command) {
    return new Promise((resolve, reject) => {
      const parts = command.split(' ');
      const cmd = parts[0];
      const args = parts.slice(1);

      const child = spawn(cmd, args, { 
        stdio: ['pipe', 'pipe', 'pipe'],
        shell: true 
      });

      let stdout = '';
      let stderr = '';

      child.stdout.on('data', (data) => {
        stdout += data.toString();
      });

      child.stderr.on('data', (data) => {
        stderr += data.toString();
      });

      child.on('close', (code) => {
        resolve({ code, stdout, stderr });
      });

      child.on('error', (error) => {
        reject(error);
      });

      // Timeout after 5 minutes
      setTimeout(() => {
        child.kill();
        reject(new Error('Test timeout after 5 minutes'));
      }, 5 * 60 * 1000);
    });
  }

  async generateFinalReport() {
    const passed = this.results.testRuns.filter(t => t.status === 'PASS').length;
    const failed = this.results.testRuns.filter(t => t.status === 'FAIL').length;
    const errors = this.results.testRuns.filter(t => t.status === 'ERROR').length;
    const total = this.results.testRuns.length;

    this.results.summary = {
      totalTests: total,
      passed: passed,
      failed: failed,
      errors: errors,
      successRate: total > 0 ? (passed / total * 100).toFixed(1) : 0,
      overallStatus: failed === 0 && errors === 0 ? 'PASS' : 'FAIL',
      duration: this.results.endTime - this.results.startTime
    };

    // Generate detailed report
    const report = {
      metadata: {
        generatedAt: this.results.endTime.toISOString(),
        totalDuration: this.results.summary.duration,
        verificationMode: process.argv[2] || 'full'
      },
      summary: this.results.summary,
      testRuns: this.results.testRuns,
      recommendations: this.generateRecommendations()
    };

    const reportPath = `verification-report-${Date.now()}.json`;
    await fs.writeJson(reportPath, report, { spaces: 2 });
    
    console.log(`📄 Detailed report saved to: ${reportPath}`);
  }

  generateRecommendations() {
    const recommendations = [];
    
    const failedTests = this.results.testRuns.filter(t => t.status === 'FAIL');
    const errorTests = this.results.testRuns.filter(t => t.status === 'ERROR');

    if (failedTests.length > 0) {
      recommendations.push({
        priority: 'HIGH',
        message: `Fix ${failedTests.length} failing tests`,
        tests: failedTests.map(t => t.name)
      });
    }

    if (errorTests.length > 0) {
      recommendations.push({
        priority: 'CRITICAL',
        message: `Resolve ${errorTests.length} test execution errors`,
        tests: errorTests.map(t => t.name)
      });
    }

    if (this.results.summary.successRate < 90) {
      recommendations.push({
        priority: 'HIGH',
        message: 'Low success rate indicates system issues',
        action: 'Review system configuration and dependencies'
      });
    }

    if (recommendations.length === 0) {
      recommendations.push({
        priority: 'INFO',
        message: 'All tests passed successfully',
        action: 'System is ready for production deployment'
      });
    }

    return recommendations;
  }

  displaySummary() {
    const { summary } = this.results;
    
    console.log('\n' + '='.repeat(60));
    console.log('📊 VERIFICATION SUMMARY');
    console.log('='.repeat(60));
    
    console.log(`\n🎯 Overall Status: ${summary.overallStatus === 'PASS' ? '✅ PASSED' : '❌ FAILED'}`);
    console.log(`\n📈 Test Results:`);
    console.log(`   Total Tests: ${summary.totalTests}`);
    console.log(`   ✅ Passed: ${summary.passed}`);
    console.log(`   ❌ Failed: ${summary.failed}`);
    console.log(`   💥 Errors: ${summary.errors}`);
    console.log(`   📊 Success Rate: ${summary.successRate}%`);
    console.log(`   ⏱️  Duration: ${(summary.duration / 1000).toFixed(1)} seconds`);

    if (summary.overallStatus === 'PASS') {
      console.log('\n🎉 SUCCESS: Application verification completed successfully!');
      console.log('🚀 Your Gmail Account Creator is ready for deployment.');
    } else {
      console.log('\n⚠️  WARNING: Some tests failed. Please review and fix issues before deployment.');
    }

    console.log('\n📚 Next Steps:');
    if (summary.overallStatus === 'PASS') {
      console.log('   1. Deploy the application to your internet cafe environment');
      console.log('   2. Setup NordVPN credentials: npm run create-accounts -- --setup-vpn');
      console.log('   3. Start creating accounts: npm run create-accounts -- --count=2000');
    } else {
      console.log('   1. Review the detailed verification report');
      console.log('   2. Fix failing tests and resolve errors');
      console.log('   3. Re-run verification: npm run verify-app');
    }
  }
}

// CLI execution
if (require.main === module) {
  const args = process.argv.slice(2);
  const mode = args[0] || 'full';
  
  const runner = new VerificationRunner();
  runner.runVerification(mode).catch(console.error);
}

module.exports = VerificationRunner;