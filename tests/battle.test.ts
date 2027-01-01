import assert from "node:assert/strict";
import { test } from "node:test";
import { asks, canPay, readEffect, type Attack } from "../src/lib/mesa/battle";

test("energy pays typed costs first and anything fills colourless", () => {
  assert.equal(canPay(["Fogo", "Incolor"], ["Água", "Fogo"]), true);
  assert.equal(canPay(["Fogo", "Incolor"], ["Fogo"]), false);
  assert.equal(canPay(["Fogo", "Fogo"], ["Fogo", "Água"]), false);
  assert.equal(canPay(["Fogo", "Água"], ["*", "Fogo"]), true);
  assert.equal(canPay([], []), true);
});

test("common effect sentences become steps", () => {
  assert.deepEqual(readEffect(null), []);
  assert.deepEqual(readEffect("O Pokémon Ativo do seu oponente agora está Envenenado."), [{ k: "mark", who: "foe", marks: ["Envenenado"] }]);
  assert.deepEqual(readEffect("Este Pokémon também causa 30 pontos de dano a si mesmo."), [{ k: "recoil", n: 30 }]);
  assert.deepEqual(readEffect("Jogue 1 moeda. Se sair cara, este ataque causará 20 pontos de dano a mais."), [
    { k: "flip", n: 1 }, { k: "plus", n: 20, if: { is: "heads" } },
  ]);
});

test("a sentence it cannot read is left for the players, never guessed", () => {
  const steps = readEffect("Troque este Pokémon por um dos seus Pokémon no Banco.");
  assert.deepEqual(steps.map((s) => s.k), ["note"]);
});

test("heads without a coin of this attack is not trusted", () => {
  assert.deepEqual(readEffect("Se sair cara, este ataque causará 20 pontos de dano a mais.").map((s) => s.k), ["note"]);
});

test("the table asks for the damage it cannot count", () => {
  const a: Attack = { name: "x", cost: [], damage: 10, mod: "+", text: "Causa mais dano conforme a lua." };
  assert.equal(asks(a), true);
  assert.equal(asks({ ...a, mod: "" }), false);
});
