import { ROLES } from '@vault/common/constants';

import { canUseFile } from './file-access';

const user = { id: 1, role: ROLES.USER };
const admin = { id: 2, role: ROLES.ADMIN };

describe('canUseFile', () => {
  it('lets anyone use their own upload', () => {
    expect(canUseFile({ id: 10, userId: 1 }, user, [])).toBe(true);
  });

  it("refuses someone else's upload", () => {
    expect(canUseFile({ id: 10, userId: 3 }, user, [])).toBe(false);
  });

  it("keeps someone else's file that is already held", () => {
    expect(canUseFile({ id: 10, userId: 3 }, user, [10])).toBe(true);
  });

  it('lets an admin use any file', () => {
    expect(canUseFile({ id: 10, userId: 3 }, admin, [])).toBe(true);
  });
});
