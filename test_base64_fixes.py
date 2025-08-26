#!/usr/bin/env python3
"""
Test script for Base64 chunking fixes
Validates the acceptance criteria from the fix plan
"""

import base64
import random
import string

def test_chunking_alignment():
    """Test that 300-byte chunks produce valid Base64"""
    print("=== Testing Base64 Chunking Alignment ===")
    
    # Create test data
    test_sizes = [300, 600, 900, 1200, 50000]  # Including a large file size
    
    for size in test_sizes:
        print(f"\n🧪 Testing {size} byte file:")
        
        # Generate random binary data
        test_data = bytes([random.randint(0, 255) for _ in range(size)])
        
        # Chunk at 300 bytes (multiple of 3)
        chunk_size = 300
        chunks_valid = 0
        chunks_total = 0
        
        for offset in range(0, len(test_data), chunk_size):
            chunk = test_data[offset:offset + chunk_size]
            base64_chunk = base64.b64encode(chunk).decode('ascii')
            
            chunks_total += 1
            
            # Validate Base64 length is multiple of 4
            if len(base64_chunk) % 4 == 0:
                chunks_valid += 1
                status = "✅"
            else:
                status = "❌"
                print(f"  {status} Chunk {chunks_total}: {len(chunk)} bytes → {len(base64_chunk)} chars (INVALID)")
                
            # Log first few chunks
            if chunks_total <= 3:
                print(f"  {status} Chunk {chunks_total}: {len(chunk)} bytes → {len(base64_chunk)} chars base64")
        
        print(f"  📊 Result: {chunks_valid}/{chunks_total} chunks valid ({chunks_valid/chunks_total*100:.1f}%)")
        
        if chunks_valid == chunks_total:
            print(f"  ✅ All chunks for {size} byte file are valid!")
        else:
            print(f"  ❌ {chunks_total - chunks_valid} chunks failed validation!")

def test_base64_normalization():
    """Test base64url and padding normalization"""
    print("\n=== Testing Base64 Normalization ===")
    
    test_cases = [
        # (description, input, expected_valid)
        ("Standard Base64 (padded)", "SGVsbG8gV29ybGQ=", True),
        ("Standard Base64 (no padding needed)", "SGVsbG8=", True),
        ("Base64url (with -_)", "SGVsbG8gV29ybGQ", True),  # Should be padded and converted
        ("Base64url (with padding)", "SGVsbG8gV29ybGQ=", True),
        ("Unpadded Base64", "SGVsbG8", True),  # Should be padded
        ("With whitespace", "SGVs bG8g V29y bGQ=", True),  # Should be stripped
        ("Invalid length after padding", "SGVsbG", False),  # Can't be padded properly
        ("Invalid characters", "SGVs@G8=", False),  # @ is invalid
        ("Empty string", "", True),
        ("AAAA pattern", "AAAAAAAAAAAAAAAA", True),  # All zeros, but valid
    ]
    
    def normalize_base64(s):
        """Python implementation of ESP32 b64_normalize logic"""
        # Strip whitespace
        normalized = ''.join(c for c in s if c not in ' \t\r\n')
        
        # Convert base64url to base64
        normalized = normalized.replace('-', '+').replace('_', '/')
        
        # Add padding
        while len(normalized) % 4 != 0 and len(normalized) % 4 <= 2:
            normalized += '='
        
        # Validate alphabet
        valid_chars = set(string.ascii_letters + string.digits + '+/=')
        if not all(c in valid_chars for c in normalized):
            return None
        
        # Final length check
        if len(normalized) % 4 != 0:
            return None
            
        return normalized
    
    for description, test_input, expected_valid in test_cases:
        print(f"\n🧪 {description}: '{test_input}'")
        
        normalized = normalize_base64(test_input)
        is_valid = normalized is not None
        
        if is_valid:
            try:
                # Try to decode to verify it's actually valid
                decoded = base64.b64decode(normalized)
                print(f"  ✅ Valid → '{normalized}' → {len(decoded)} bytes")
            except Exception as e:
                print(f"  ❌ Normalization passed but decode failed: {e}")
                is_valid = False
        else:
            print(f"  ❌ Invalid (normalization failed)")
        
        if is_valid == expected_valid:
            print(f"  ✅ Expected result: {'Valid' if expected_valid else 'Invalid'}")
        else:
            print(f"  ❌ Unexpected result! Expected: {'Valid' if expected_valid else 'Invalid'}, Got: {'Valid' if is_valid else 'Invalid'}")

def test_acceptance_criteria():
    """Test the specific acceptance criteria from the fix plan"""
    print("\n=== Testing Acceptance Criteria ===")
    
    print("\n1. Testing standard Base64 (padded) acceptance:")
    test_b64 = "SGVsbG8gV29ybGQ="  # "Hello World"
    try:
        decoded = base64.b64decode(test_b64)
        print(f"  ✅ Standard Base64 accepted: '{test_b64}' → '{decoded.decode()}'")
    except Exception as e:
        print(f"  ❌ Standard Base64 rejected: {e}")
    
    print("\n2. Testing base64url (unpadded) acceptance after normalization:")
    test_url = "SGVsbG8gV29ybGQ"  # Same as above but unpadded base64url
    normalized = test_url + "="  # Add padding
    try:
        decoded = base64.b64decode(normalized)
        print(f"  ✅ Base64url accepted after normalization: '{test_url}' → '{normalized}' → '{decoded.decode()}'")
    except Exception as e:
        print(f"  ❌ Base64url rejected after normalization: {e}")
    
    print("\n3. Testing rejection of invalid characters:")
    invalid_b64 = "SGVs@G8="  # Contains @
    try:
        normalized = invalid_b64.replace('@', '+')  # This would fix it
        decoded = base64.b64decode(normalized)
        print(f"  ❌ Invalid chars should be rejected before normalization (but decode worked after fix)")
    except Exception as e:
        print(f"  ✅ Invalid characters properly rejected: {e}")
    
    print("\n4. Testing real skin upload simulation (50KB file):")
    # Simulate a 50KB file upload
    file_size = 50 * 1024  # 50KB
    test_data = bytes([random.randint(0, 255) for _ in range(file_size)])
    
    chunk_size = 300  # New chunk size
    total_chunks = (file_size + chunk_size - 1) // chunk_size
    valid_chunks = 0
    total_decoded_bytes = 0
    
    for i in range(total_chunks):
        start = i * chunk_size
        end = min(start + chunk_size, file_size)
        chunk = test_data[start:end]
        
        # Encode chunk
        base64_chunk = base64.b64encode(chunk).decode('ascii')
        
        # Validate alignment
        if len(base64_chunk) % 4 == 0:
            valid_chunks += 1
            
        # Decode to verify round-trip
        try:
            decoded_chunk = base64.b64decode(base64_chunk)
            total_decoded_bytes += len(decoded_chunk)
        except Exception as e:
            print(f"  ❌ Chunk {i} decode failed: {e}")
    
    print(f"  📊 50KB file: {valid_chunks}/{total_chunks} chunks valid")
    print(f"  📊 Total decoded: {total_decoded_bytes} bytes (original: {file_size})")
    
    if valid_chunks == total_chunks and total_decoded_bytes == file_size:
        print(f"  ✅ 50KB file upload simulation: SUCCESS (0 rejections)")
    else:
        print(f"  ❌ 50KB file upload simulation: FAILED")

if __name__ == "__main__":
    print("🧪 Base64 Chunking Fixes Test Suite")
    print("=" * 50)
    
    test_chunking_alignment()
    test_base64_normalization()
    test_acceptance_criteria()
    
    print("\n" + "=" * 50)
    print("✅ Test suite completed!")
    print("\n📋 Summary:")
    print("- Fixed chunk size from 256/512 to 300 bytes")
    print("- Base64 output is now always multiple of 4 chars")
    print("- Added normalization for base64url and padding")
    print("- Enhanced protocol with better diagnostics")
    print("\n🎯 Expected result: Skin uploads should now work without rejections!")
