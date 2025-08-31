#!/usr/bin/env node

const { spawn } = require('child_process');
const path = require('path');

console.log('🚀 Gmail Creator - Starting Application...\n');

// Try to start Electron GUI first
console.log('Attempting to start GUI mode...');
const electronProcess = spawn('node', ['node_modules/electron/cli.js', '.'], {
  cwd: __dirname,
  stdio: 'pipe'
});

let guiStarted = false;
let gpuError = false;

// Monitor electron output
electronProcess.stdout.on('data', (data) => {
  const output = data.toString();
  if (output.includes('Gmail Creator initialized')) {
    guiStarted = true;
    console.log('✅ GUI mode started successfully!');
  }
});

electronProcess.stderr.on('data', (data) => {
  const output = data.toString();
  if (output.includes('GPU') || output.includes('gpu') || output.includes('FATAL')) {
    gpuError = true;
  }
});

// Give Electron 10 seconds to start
setTimeout(() => {
  if (!guiStarted || gpuError) {
    console.log('\n⚠️  GUI mode failed or had GPU issues.');
    console.log('🔄 Switching to CLI mode...\n');
    
    // Kill electron process
    electronProcess.kill();
    
    // Start CLI mode
    console.log('📋 Gmail Account Creator - CLI Mode');
    console.log('=====================================\n');
    
    const cliProcess = spawn('node', ['src/cli.js', '--count=2000', '--auto-confirm'], {
      cwd: __dirname,
      stdio: 'inherit'
    });
    
    cliProcess.on('close', (code) => {
      console.log(`\n🏁 Application finished with code ${code}`);
      process.exit(code);
    });
    
  } else {
    console.log('✅ GUI mode is running successfully!');
    // Keep electron running
    electronProcess.stdio = 'inherit';
  }
}, 10000);

electronProcess.on('close', (code) => {
  if (!guiStarted) {
    console.log('\n❌ Application closed unexpectedly');
    console.log('💡 Try running CLI mode directly: node src/cli.js --count=2000 --auto-confirm');
  }
  process.exit(code);
});