#!/usr/bin/env node
/**
 * Bongo Cat V2 - Skin System Test Script
 * Tests the new comprehensive skin management system
 * 
 * Usage: node test-skin-system.js
 */

const path = require('path');
const fs = require('fs').promises;
const { EventEmitter } = require('events');

// Import our skin manager
const SkinManager = require('./src/skin-manager');

class MockSerialManager {
  constructor() {
    this.isConnected = true;
  }

  async sendCommand(command) {
    console.log(`📡 Serial Command: ${command}`);
    
    // Simulate ESP32 responses
    if (command === 'SKIN_STATUS') {
      return 'Current skin: default\nUsing dynamic: no\nFree heap: 123456 bytes';
    }
    
    return 'OK';
  }
}

async function testSkinSystem() {
  console.log('🧪 Testing Bongo Cat V2 Skin Management System');
  console.log('=' * 60);
  
  try {
    // Initialize components
    const eventEmitter = new EventEmitter();
    const skinManager = new SkinManager(eventEmitter);
    const mockSerial = new MockSerialManager();
    
    console.log('\n1️⃣ Testing Skin Discovery');
    console.log('-'.repeat(30));
    
    // Test skin discovery
    const skins = await skinManager.discoverSkins();
    console.log(`✅ Found ${skins.length} skins:`);
    
    skins.forEach((skin, index) => {
      console.log(`   ${index + 1}. ${skin.displayName} (${skin.name})`);
      console.log(`      Status: ${skin.status}`);
      console.log(`      Sprites: ${skin.spriteCount}`);
      console.log(`      Preview: ${skin.hasPreview ? 'Yes' : 'No'}`);
      console.log('');
    });
    
    console.log('\n2️⃣ Testing Skin Conversion');
    console.log('-'.repeat(30));
    
    // Find a skin that needs conversion
    const skinToConvert = skins.find(s => s.status === 'needs_conversion');
    
    if (skinToConvert) {
      console.log(`🔄 Testing conversion of "${skinToConvert.name}"...`);
      
      try {
        const result = await skinManager.convertSkinToBinary(skinToConvert.name, (progress) => {
          console.log(`   Progress: ${progress.phase} - ${progress.message} (${progress.progress}%)`);
        });
        
        if (result.success) {
          console.log('✅ Conversion test successful!');
        }
      } catch (error) {
        console.log(`⚠️ Conversion test failed (expected if Python not available): ${error.message}`);
      }
    } else {
      console.log('ℹ️ No skins found that need conversion');
    }
    
    console.log('\n3️⃣ Testing Skin Upload Simulation');
    console.log('-'.repeat(30));
    
    // Test skin upload with default skin
    console.log('🔄 Testing default skin application...');
    
    try {
      const result = await skinManager.uploadSkinToESP32('default', mockSerial, (progress) => {
        console.log(`   Progress: ${progress.phase} - ${progress.message} (${progress.progress}%)`);
      });
      
      if (result.success) {
        console.log('✅ Default skin application successful!');
      }
    } catch (error) {
      console.log(`❌ Default skin test failed: ${error.message}`);
    }
    
    // Test custom skin upload if available
    const customSkin = skins.find(s => !s.isDefault && s.status === 'ready');
    
    if (customSkin) {
      console.log(`🔄 Testing custom skin upload: "${customSkin.name}"...`);
      
      try {
        const result = await skinManager.uploadSkinToESP32(customSkin.name, mockSerial, (progress) => {
          console.log(`   Progress: ${progress.phase} - ${progress.message} (${progress.progress}%)`);
        });
        
        if (result.success) {
          console.log('✅ Custom skin upload simulation successful!');
        }
      } catch (error) {
        console.log(`❌ Custom skin test failed: ${error.message}`);
      }
    } else {
      console.log('ℹ️ No ready custom skins found for upload test');
    }
    
    console.log('\n4️⃣ Testing Current Skin Status');
    console.log('-'.repeat(30));
    
    try {
      const skinStatus = await skinManager.getCurrentSkinFromESP32(mockSerial);
      console.log(`✅ Current skin status: ${JSON.stringify(skinStatus, null, 2)}`);
    } catch (error) {
      console.log(`❌ Skin status test failed: ${error.message}`);
    }
    
    console.log('\n🎉 Skin System Test Complete!');
    console.log('=' * 60);
    console.log('Summary:');
    console.log(`• Discovered ${skins.length} skins`);
    console.log(`• Default skin: Available`);
    console.log(`• Custom skins: ${skins.filter(s => !s.isDefault).length}`);
    console.log(`• Ready skins: ${skins.filter(s => s.status === 'ready').length}`);
    console.log(`• Skins needing conversion: ${skins.filter(s => s.status === 'needs_conversion').length}`);
    
    console.log('\n💡 Next Steps:');
    console.log('1. Start the Electron app: npm start');
    console.log('2. Open Settings → Skin Manager');
    console.log('3. Browse and apply skins visually');
    console.log('4. Connect to ESP32 for actual skin switching');
    
  } catch (error) {
    console.error('❌ Test failed:', error);
  }
}

// Check if we're running this script directly
if (require.main === module) {
  testSkinSystem().catch(console.error);
}

module.exports = { testSkinSystem };
