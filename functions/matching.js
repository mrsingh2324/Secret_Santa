const crypto = require("node:crypto");

function secureRandomIndex(length) {
  if (!Number.isSafeInteger(length) || length < 1) {
    throw new Error("Cannot select a random index from an empty list.");
  }
  const limit = 0xffffffff - (0xffffffff % length);
  let value;
  do {
    value = crypto.randomInt(0, 0x100000000);
  } while (value >= limit);
  return value % length;
}

function secureShuffle(array) {
  const result = [...array];
  for (let index = result.length - 1; index > 0; index -= 1) {
    const swapIndex = secureRandomIndex(index + 1);
    [result[index], result[swapIndex]] = [result[swapIndex], result[index]];
  }
  return result;
}

function createCircularAssignments(members) {
  if (!Array.isArray(members) || members.length < 2) {
    throw new Error("At least two participants are required.");
  }
  if (new Set(members.map((member) => member.id)).size !== members.length) {
    throw new Error("Participant IDs must be unique.");
  }

  const shuffled = secureShuffle(members);
  return shuffled.map((giver, index) => ({
    giverMemberId: giver.id,
    recipientMemberId: shuffled[(index + 1) % shuffled.length].id,
  }));
}

module.exports = {
  secureShuffle,
  createCircularAssignments,
};
