import { describe, expect, it } from 'vitest';

import { publicContact } from './public-contact';

describe('publicContact', () => {
  it('drops the sample contact details shipped with the white-label config', () => {
    expect(
      publicContact({
        address: 'ul. Przykładowa 1, 00-001 Warszawa',
        email: 'kontakt@zglosto.example',
        phone: '+48 22 000 00 00',
        officeHours: 'Poniedziałek–piątek, 8:00–16:00',
      }),
    ).toEqual({ address: null, email: null, phone: null, officeHours: null });
  });

  it('drops English sample addresses and reserved documentation domains', () => {
    const contact = publicContact({
      address: '1 Example Street, 00-001 Warsaw',
      email: 'office@example.com',
      phone: null,
      officeHours: null,
    });
    expect(contact.address).toBeNull();
    expect(contact.email).toBeNull();
  });

  it('keeps real contact details and their office hours', () => {
    expect(
      publicContact({
        address: 'pl. Bankowy 3/5, 00-950 Warszawa',
        email: 'office@city.cluster.local',
        phone: '+48 22 443 00 00',
        officeHours: 'Pn–Pt 8:00–16:00',
      }),
    ).toEqual({
      address: 'pl. Bankowy 3/5, 00-950 Warszawa',
      email: 'office@city.cluster.local',
      phone: '+48 22 443 00 00',
      officeHours: 'Pn–Pt 8:00–16:00',
    });
  });

  it.each(['19 115', '19 650', '986'])('keeps the short municipal number %s', (phone) => {
    expect(
      publicContact({
        address: 'ul. Przykładowa 1',
        email: 'kontakt@zglosto.example',
        phone,
        officeHours: 'Pn–Pt 8:00–16:00',
      }),
    ).toEqual({ address: null, email: null, phone, officeHours: 'Pn–Pt 8:00–16:00' });
  });

  it.each(['', '---', '000', '00 00'])('drops the empty or all-zero phone %j', (phone) => {
    expect(publicContact({ address: '', email: '', phone, officeHours: null }).phone).toBeNull();
  });
});
