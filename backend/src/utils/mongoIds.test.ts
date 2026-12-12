import { ownedByIdFilter, toObjectIdString } from './mongoIds';

describe('toObjectIdString', () => {
  it('accepts a 24-hex ObjectId string', () => {
    expect(toObjectIdString('64b7f0c2a1b2c3d4e5f60718')).toBe('64b7f0c2a1b2c3d4e5f60718');
  });

  it.each([
    [{ $ne: null }],
    [{ $gt: '' }],
    [['64b7f0c2a1b2c3d4e5f60718']],
    [123],
    [null],
    [undefined],
    ['not-an-id'],
    ['64b7f0c2a1b2c3d4e5f6071'],
    ['64b7f0c2a1b2c3d4e5f60718 '],
  ])('rejects %p', (value) => {
    expect(() => toObjectIdString(value, 'projectId')).toThrow('Invalid projectId');
  });
});

describe('ownedByIdFilter', () => {
  it('builds a literal $eq filter scoped to the user', () => {
    expect(ownedByIdFilter('64b7f0c2a1b2c3d4e5f60718', 'user-1')).toEqual({
      _id: { $eq: '64b7f0c2a1b2c3d4e5f60718' },
      userId: { $eq: 'user-1' },
    });
  });

  it('rejects operator objects and a missing user', () => {
    expect(() => ownedByIdFilter({ $ne: null }, 'user-1')).toThrow();
    expect(() => ownedByIdFilter('64b7f0c2a1b2c3d4e5f60718', '')).toThrow();
  });
});
