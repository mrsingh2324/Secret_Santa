const test = require("node:test");
const assert = require("node:assert/strict");
const { secureShuffle, createCircularAssignments } = require("./matching");

test("secure shuffle preserves every participant", () => {
  const members = [
    { id: "a" },
    { id: "b" },
    { id: "c" },
    { id: "d" },
  ];
  const shuffled = secureShuffle(members);

  assert.equal(shuffled.length, members.length);
  assert.deepEqual(
    [...shuffled].map((member) => member.id).sort(),
    ["a", "b", "c", "d"],
  );
});

test("circular assignments cover every giver and never self-match", () => {
  const members = [
    { id: "a" },
    { id: "b" },
    { id: "c" },
  ];

  for (let attempt = 0; attempt < 100; attempt += 1) {
    const assignments = createCircularAssignments(members);
    assert.equal(assignments.length, members.length);

    const giverIds = assignments.map((assignment) => assignment.giverMemberId).sort();
    const recipientIds = assignments
      .map((assignment) => assignment.recipientMemberId)
      .sort();

    assert.deepEqual(giverIds, ["a", "b", "c"]);
    assert.deepEqual(recipientIds, ["a", "b", "c"]);
    for (const assignment of assignments) {
      assert.notEqual(assignment.giverMemberId, assignment.recipientMemberId);
    }
  }
});

test("matching rejects too few or duplicate participants", () => {
  assert.throws(() => createCircularAssignments([{ id: "a" }]));
  assert.throws(() =>
    createCircularAssignments([{ id: "a" }, { id: "a" }]),
  );
});
