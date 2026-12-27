import assert from "node:assert/strict";
import test from "node:test";
import { activeLanguage, setActiveLanguage } from "../language/activeLanguage.js";
import { creditRole } from "./creditRole.js";
import { buildFilmography, filmographyRoleLabel } from "./filmography.js";

const produced = { character: "Ben", job: "Director · Executive Producer" };
const crew = [{ id: 1, media_type: "movie", kind: "crew", department: "Production", job: "Executive Producer", title: "Air" }];

test("en español el trabajo sale traducido, también si hay varios", () => {
  assert.equal(creditRole(produced), "como Ben · Director · Productor ejecutivo");
  assert.equal(creditRole({ job: "Gaffer" }), "Gaffer");
  assert.equal(creditRole({}), null);
  assert.equal(filmographyRoleLabel({ roles: ["Executive Producer"] }, "Production"), "Productor ejecutivo");
});

test("la filmografía se busca por el trabajo que se lee y por el de TMDb", () => {
  assert.equal(buildFilmography(crew, { query: "ejecutivo" }).length, 1);
  assert.equal(buildFilmography(crew, { query: "executive" }).length, 1);
  assert.equal(buildFilmography(crew, { query: "como" }).length, 0);
});

test("en inglés queda el trabajo de TMDb", () => {
  const spanish = activeLanguage();
  setActiveLanguage({ ...spanish, lang: "en", t: (text, values) => (text === "como {value}" ? `as ${values.value}` : text) });
  try {
    assert.equal(creditRole(produced), "as Ben · Director · Executive Producer");
    assert.equal(filmographyRoleLabel({ roles: ["Executive Producer"] }, "Production"), "Executive Producer");
  } finally {
    setActiveLanguage(spanish);
  }
});
