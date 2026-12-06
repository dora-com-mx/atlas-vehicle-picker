// In-memory fixture. No catalog requests, credentials or customer data.
export const vehicle = Object.freeze({id: 'demo-01', year: 2020, make: 'Example',
  model: 'Comet', trim: '', label: '2020 Example Comet', source: 'fixture'});
export const catalog = {
  id: 'fixture',
  async search(query, {limit, signal}) {
    signal?.throwIfAborted();
    const items = vehicle.label.toLowerCase().includes(query.toLowerCase()) ? [vehicle] : [];
    return {query, limit, items: items.slice(0, limit), bounded: false};
  },
  async resolve(identity, {signal}) {
    signal?.throwIfAborted();
    if (!['id','year','make','model'].every(key => identity[key] === vehicle[key])) {
      throw new Error('Fixture identity not found');
    }
    return vehicle;
  },
  abort() {} // No pending I/O.
};
