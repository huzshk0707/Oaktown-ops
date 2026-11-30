const test = require("node:test");
const assert = require("node:assert/strict");
const { recordDraft } = require("../docs/secure-records/record-draft.cjs");
const cases = [
  [
    "valid property-scoped metadata",
    {
      "kind": "lockbox",
      "propertyId": "10000000-0000-4000-8000-000000000001",
      "unitId": "10000000-0000-4000-8000-000000000002",
      "deviceId": "10000000-0000-4000-8000-000000000003",
      "sourceKind": "staff_report",
      "verification": "unverified"
    },
    true
  ],
  [
    "valid account-scoped metadata",
    {
      "kind": "utility_verifier",
      "accountId": "10000000-0000-4000-8000-000000000004",
      "sourceKind": "owner_confirmation",
      "verification": "unverified"
    },
    true
  ],
  [
    "missing device",
    {
      "kind": "lockbox",
      "propertyId": "10000000-0000-4000-8000-000000000001",
      "unitId": "10000000-0000-4000-8000-000000000002",
      "deviceId": null,
      "sourceKind": "staff_report",
      "verification": "unverified"
    },
    false
  ],
  [
    "unknown kind",
    {
      "kind": "anything",
      "propertyId": "10000000-0000-4000-8000-000000000001",
      "unitId": "10000000-0000-4000-8000-000000000002",
      "deviceId": "10000000-0000-4000-8000-000000000003",
      "sourceKind": "staff_report",
      "verification": "unverified"
    },
    false
  ],
  [
    "unknown property ID",
    {
      "kind": "lockbox",
      "propertyId": "fictional address",
      "unitId": "10000000-0000-4000-8000-000000000002",
      "deviceId": "10000000-0000-4000-8000-000000000003",
      "sourceKind": "staff_report",
      "verification": "unverified"
    },
    false
  ],
  [
    "mixed account and property scope",
    {
      "kind": "lockbox",
      "propertyId": "10000000-0000-4000-8000-000000000001",
      "unitId": "10000000-0000-4000-8000-000000000002",
      "deviceId": "10000000-0000-4000-8000-000000000003",
      "sourceKind": "staff_report",
      "verification": "unverified",
      "accountId": "10000000-0000-4000-8000-000000000004"
    },
    false
  ],
  [
    "reject plaintext-bearing unexpected fields",
    {
      "kind": "lockbox",
      "propertyId": "10000000-0000-4000-8000-000000000001",
      "unitId": "10000000-0000-4000-8000-000000000002",
      "deviceId": "10000000-0000-4000-8000-000000000003",
      "sourceKind": "staff_report",
      "verification": "unverified",
      "value": "SYNTHETIC-NOT-A-SECRET"
    },
    false
  ],
  [
    "reject unreviewed verification",
    {
      "kind": "lockbox",
      "propertyId": "10000000-0000-4000-8000-000000000001",
      "unitId": "10000000-0000-4000-8000-000000000002",
      "deviceId": "10000000-0000-4000-8000-000000000003",
      "sourceKind": "staff_report",
      "verification": "verified"
    },
    false
  ],
  [
    "reject unknown source",
    {
      "kind": "lockbox",
      "propertyId": "10000000-0000-4000-8000-000000000001",
      "unitId": "10000000-0000-4000-8000-000000000002",
      "deviceId": "10000000-0000-4000-8000-000000000003",
      "sourceKind": "other",
      "verification": "unverified"
    },
    false
  ],
  [
    "reject malformed expiry",
    {
      "kind": "lockbox",
      "propertyId": "10000000-0000-4000-8000-000000000001",
      "unitId": "10000000-0000-4000-8000-000000000002",
      "deviceId": "10000000-0000-4000-8000-000000000003",
      "sourceKind": "staff_report",
      "verification": "unverified",
      "expiresAt": "tomorrow"
    },
    false
  ],
  [
    "reject impossible calendar date",
    {
      "kind": "lockbox",
      "propertyId": "10000000-0000-4000-8000-000000000001",
      "unitId": "10000000-0000-4000-8000-000000000002",
      "deviceId": "10000000-0000-4000-8000-000000000003",
      "sourceKind": "staff_report",
      "verification": "unverified",
      "expiresAt": "2026-02-30T00:00:00.000Z"
    },
    false
  ],
  [
    "accept explicit expiry",
    {
      "kind": "lockbox",
      "propertyId": "10000000-0000-4000-8000-000000000001",
      "unitId": "10000000-0000-4000-8000-000000000002",
      "deviceId": "10000000-0000-4000-8000-000000000003",
      "sourceKind": "staff_report",
      "verification": "unverified",
      "expiresAt": "2027-01-01T00:00:00.000Z"
    },
    true
  ]
];
for (const [name,input,ok] of cases) test(name,()=>{if(ok){const result=recordDraft(input);assert.ok(Object.isFrozen(result));assert.equal(result.verification,"unverified");assert.equal(Object.hasOwn(result,"value"),false);}else assert.throws(()=>recordDraft(input));});
