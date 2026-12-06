import assert from "node:assert/strict";
import { test } from "node:test";

import { isAllowedRecipient, mailRouteFor, parseRecipientList } from "./mail-routing.js";

const allowed = parseRecipientList(" Ana@Gmail.com , @prowebsystems.rs,, ");

test("the list is trimmed and lowercased", () => {
  assert.deepEqual(allowed, ["ana@gmail.com", "@prowebsystems.rs"]);
  assert.deepEqual(parseRecipientList(undefined), []);
});

test("listed addresses, their plus tags and listed domains are allowed", () => {
  assert.equal(isAllowedRecipient("ana@gmail.com", allowed), true);
  assert.equal(isAllowedRecipient("ANA+qa1@gmail.com", allowed), true);
  assert.equal(isAllowedRecipient("tester@prowebsystems.rs", allowed), true);
});

test("other addresses and look-alike domains are not", () => {
  assert.equal(isAllowedRecipient("marko@gmail.com", allowed), false);
  assert.equal(isAllowedRecipient("ana@gmail.com.evil.test", allowed), false);
  assert.equal(isAllowedRecipient("x@evilprowebsystems.rs", allowed), false);
  assert.equal(isAllowedRecipient("x@mail.prowebsystems.rs", allowed), false);
});

test("recipients off the list go to the test inbox, or nowhere without one", () => {
  const config = { smtpHost: "smtp.example.com", catchHost: "mailpit", allowed };
  assert.equal(mailRouteFor("ana+qa2@gmail.com", config), "SMTP");
  assert.equal(mailRouteFor("marko@gmail.com", config), "CATCH");
  assert.equal(mailRouteFor("marko@gmail.com", { ...config, catchHost: undefined }), "NONE");
});

test("an empty list sends everything through SMTP_HOST, no SMTP_HOST sends nothing", () => {
  assert.equal(mailRouteFor("marko@gmail.com", { smtpHost: "smtp.example.com", catchHost: "mailpit", allowed: [] }), "SMTP");
  assert.equal(mailRouteFor("ana@gmail.com", { catchHost: "mailpit", allowed }), "NONE");
});
