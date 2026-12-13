// Run this in the browser console while logged in as admin
// Open F12 -> Console -> paste this whole script -> press Enter

(async () => {
  const { createClient } = await import('https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm');
  const sb = createClient(
    'https://kffymxzyqnmsvhdkglnh.supabase.co',
    'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImtmZnlteHp5cW5tc3ZoZGtnbG5oIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTU4MTkzMjksImV4cCI6MjExMTM5NTMyOX0._hsa08KwIQbKaRYu5xVehaBQUCCt15AxMnt2Bd9aF4A'
  );

  // ── 1. Create 5 driver auth accounts ──
  const drivers = [
    { name: 'Ramesh Kumar',   email: 'ramesh.kumar@triptrack.in',   password: 'Driver@1234' },
    { name: 'Suresh Yadav',   email: 'suresh.yadav@triptrack.in',   password: 'Driver@1234' },
    { name: 'Mahesh Singh',   email: 'mahesh.singh@triptrack.in',   password: 'Driver@1234' },
    { name: 'Dinesh Patel',   email: 'dinesh.patel@triptrack.in',   password: 'Driver@1234' },
    { name: 'Ganesh Sharma',  email: 'ganesh.sharma@triptrack.in',  password: 'Driver@1234' },
  ];

  console.log('Creating drivers...');
  for (const d of drivers) {
    const { error } = await sb.auth.signUp({
      email: d.email, password: d.password,
      options: { data: { full_name: d.name } }
    });
    console.log(d.name, error ? '❌ ' + error.message : '✅');
    await new Promise(r => setTimeout(r, 500));
  }

  // ── 2. Get admin session for party insert ──
  const { data: { session } } = await sb.auth.getSession();
  if (!session) { console.log('Not logged in!'); return; }

  // ── 3. Create 3 parties ──
  const parties = [
    {
      party_code: 'MM001', party_name: 'M&M Logistics',
      contact_person: 'Mohan Mehta', mobile_number: '9876543210',
      email: 'accounts@mmlogistics.in', billing_address: '12, Industrial Area, Pune - 411001',
      gstin: '27AABCM1234A1Z5', state: 'Maharashtra', state_code: '27',
      opening_balance: 0, is_active: true, created_by: session.user.id
    },
    {
      party_code: 'LT001', party_name: 'L&T Transport',
      contact_person: 'Lakshmi Tiwari', mobile_number: '9765432109',
      email: 'billing@lttransport.in', billing_address: '5, MG Road, Mumbai - 400001',
      gstin: '27AABCL5678B1Z3', state: 'Maharashtra', state_code: '27',
      opening_balance: 15000, is_active: true, created_by: session.user.id
    },
    {
      party_code: 'TR001', party_name: 'Trikaya Traders',
      contact_person: 'Trilok Kaur', mobile_number: '9654321098',
      email: 'info@trikayatraders.in', billing_address: '8, Gandhi Nagar, Nagpur - 440001',
      gstin: '27AABCT9012C1Z1', state: 'Maharashtra', state_code: '27',
      opening_balance: 5000, is_active: true, created_by: session.user.id
    },
  ];

  console.log('Creating parties...');
  const { data: partyData, error: partyErr } = await sb.from('parties').insert(parties).select();
  if (partyErr) console.log('Party error:', partyErr.message);
  else console.log('Parties created:', partyData.map(p => p.party_name).join(', '), '✅');

  console.log('\n✅ Done! Refresh the page to see drivers and parties.');
})();
