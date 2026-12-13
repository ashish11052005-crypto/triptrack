(async () => {
  const { supabase } = await import('/src/lib/supabase.ts');
  const { data: { session } } = await supabase.auth.getSession();
  if (!session) { console.log('❌ Not logged in! Please log in first.'); return; }
  console.log('✅ Logged in as:', session.user.email);

  // ── PARTIES ──────────────────────────────────────────────────────────────
  const { data: parties, error: pe } = await supabase.from('parties').insert([
    {
      party_code: 'MM001', party_name: 'M&M Logistics',
      contact_person: 'Mohan Mehta', mobile_number: '9876543210',
      email: 'accounts@mmlogistics.in',
      billing_address: '12, Industrial Area, Pune - 411001',
      gstin: '27AABCM1234A1Z5', state: 'Maharashtra', state_code: '27',
      opening_balance: 0, is_active: true, created_by: session.user.id
    },
    {
      party_code: 'LT001', party_name: 'L&T Transport',
      contact_person: 'Lakshmi Tiwari', mobile_number: '9765432109',
      email: 'billing@lttransport.in',
      billing_address: '5, MG Road, Mumbai - 400001',
      gstin: '27AABCL5678B1Z3', state: 'Maharashtra', state_code: '27',
      opening_balance: 15000, is_active: true, created_by: session.user.id
    },
    {
      party_code: 'TR001', party_name: 'Trikaya Traders',
      contact_person: 'Trilok Kaur', mobile_number: '9654321098',
      email: 'info@trikayatraders.in',
      billing_address: '8, Gandhi Nagar, Nagpur - 440001',
      gstin: '27AABCT9012C1Z1', state: 'Maharashtra', state_code: '27',
      opening_balance: 5000, is_active: true, created_by: session.user.id
    },
  ]).select();
  if (pe) console.error('❌ Parties error:', pe.message);
  else console.log('✅ Parties added:', parties.map(p => p.party_name).join(', '));

  // ── VEHICLES ─────────────────────────────────────────────────────────────
  const { data: vehicles, error: ve } = await supabase.from('vehicles').insert([
    { registration_number: 'MH-12-AB-1234', type: 'truck', model: 'Tata LPT 1613', capacity_tons: 10 },
    { registration_number: 'MH-14-CD-5678', type: 'truck', model: 'Ashok Leyland 2518', capacity_tons: 15 },
    { registration_number: 'MH-20-EF-9012', type: 'truck', model: 'Eicher Pro 3015', capacity_tons: 7.5 },
  ]).select();
  if (ve) console.error('❌ Vehicles error:', ve.message);
  else console.log('✅ Vehicles added:', vehicles.map(v => v.registration_number).join(', '));

  console.log('\n🎉 All done! Refresh the page and open Trips → New Trip.');
  console.log('Party, Driver and Vehicle dropdowns will all be populated.');
})();
