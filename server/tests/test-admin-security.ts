async function testAdminSecurity() {
  const baseUrl = 'http://localhost:3001/api';

  console.log('Testing Admin Password Protection on Sensitive Operations...\n');

  // 1. Login to get token
  const loginRes = await fetch(`${baseUrl}/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username: 'admin', password: 'admin123' })
  });
  const { token } = await loginRes.json();
  const headers = {
    'Content-Type': 'application/json',
    'Authorization': `Bearer ${token}`
  };

  // Test 1: Replenish without password -> must fail (403)
  const repNoPass = await fetch(`${baseUrl}/machines/1/replenish`, {
    method: 'POST',
    headers,
    body: JSON.stringify({ amount: 100, source: 'cash' })
  });
  console.log('1. Replenish without password status:', repNoPass.status, '(Expected: 403)');
  if (repNoPass.status !== 403) throw new Error('Expected 403 for replenish without password');

  // Test 2: Replenish with wrong password -> must fail (403)
  const repWrongPass = await fetch(`${baseUrl}/machines/1/replenish`, {
    method: 'POST',
    headers,
    body: JSON.stringify({ amount: 100, source: 'cash', admin_password: 'wrongpassword' })
  });
  console.log('2. Replenish with wrong password status:', repWrongPass.status, '(Expected: 403)');
  if (repWrongPass.status !== 403) throw new Error('Expected 403 for replenish with wrong password');

  // Test 3: Replenish with correct password -> must succeed (200)
  const repCorrectPass = await fetch(`${baseUrl}/machines/1/replenish`, {
    method: 'POST',
    headers,
    body: JSON.stringify({ amount: 100, source: 'cash', admin_password: 'admin123' })
  });
  console.log('3. Replenish with correct admin password status:', repCorrectPass.status, '(Expected: 200)');
  if (repCorrectPass.status !== 200) throw new Error('Expected 200 for replenish with correct password');

  // Create a customer first
  const custRes = await fetch(`${baseUrl}/customers`, {
    method: 'POST',
    headers,
    body: JSON.stringify({ name: 'عميل أمان', phone: '01000000000' })
  });
  const customer = await custRes.json();

  // Test 4: Create loan without password -> must fail (403)
  const loanNoPass = await fetch(`${baseUrl}/loans`, {
    method: 'POST',
    headers,
    body: JSON.stringify({ customer_id: customer.id, original_amount: 500, daily_fee_type: 'fixed', daily_fee_value: 5 })
  });
  console.log('4. Create loan without password status:', loanNoPass.status, '(Expected: 403)');
  if (loanNoPass.status !== 403) throw new Error('Expected 403 for create loan without password');

  // Test 5: Create loan with correct password -> must succeed (201)
  const loanCorrectPass = await fetch(`${baseUrl}/loans`, {
    method: 'POST',
    headers,
    body: JSON.stringify({
      customer_id: customer.id,
      original_amount: 500,
      daily_fee_type: 'fixed',
      daily_fee_value: 5,
      admin_password: 'admin123'
    })
  });
  console.log('5. Create loan with correct admin password status:', loanCorrectPass.status, '(Expected: 201)');
  if (loanCorrectPass.status !== 201) throw new Error('Expected 201 for create loan with correct password');
  const loan = await loanCorrectPass.json();

  // Test 6: Pay loan without password -> must fail (403)
  const payNoPass = await fetch(`${baseUrl}/loans/${loan.id}/pay`, {
    method: 'POST',
    headers,
    body: JSON.stringify({ total_payment: 50 })
  });
  console.log('6. Pay loan without password status:', payNoPass.status, '(Expected: 403)');
  if (payNoPass.status !== 403) throw new Error('Expected 403 for pay loan without password');

  // Test 7: Pay loan with correct password -> must succeed (200)
  const payCorrectPass = await fetch(`${baseUrl}/loans/${loan.id}/pay`, {
    method: 'POST',
    headers,
    body: JSON.stringify({ total_payment: 50, admin_password: 'admin123' })
  });
  console.log('7. Pay loan with correct admin password status:', payCorrectPass.status, '(Expected: 200)');
  if (payCorrectPass.status !== 200) throw new Error('Expected 200 for pay loan with correct password');

  // Test 8: Reset operations endpoint with correct password -> must succeed (200) and zero out everything!
  const resetRes = await fetch(`${baseUrl}/settings/reset-operations`, {
    method: 'POST',
    headers,
    body: JSON.stringify({ admin_password: 'admin123' })
  });
  console.log('8. Reset operations with admin password status:', resetRes.status, '(Expected: 200)');
  if (resetRes.status !== 200) throw new Error('Expected 200 for reset operations');

  console.log('\n🎉 ALL ADMIN SECURITY AND PASSWORD PROTECTION TESTS PASSED PERFECTLY!');
}

testAdminSecurity().catch(err => {
  console.error('❌ Test failed:', err);
  process.exit(1);
});
