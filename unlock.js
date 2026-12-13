/* Unlock shell logic: username "eshu" + password -> PBKDF2 -> AES-GCM key.
   The key lives only in sessionStorage (this tab) and the service
   worker's memory. Wrong password simply cannot decrypt the index. */
"use strict";

const $ = (s) => document.querySelector(s);
const USERNAME = "eshu";
const b64 = (buf) => btoa(String.fromCharCode(...new Uint8Array(buf)));
const unb64 = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));

function progress(pct, line) {
  $("#barFill").style.width = pct + "%";
  if (line) $("#progressLine").textContent = line;
}
function fail(msg) {
  const el = $("#msg");
  el.textContent = msg;
  const card = $("#card");
  card.classList.remove("shake"); void card.offsetWidth; card.classList.add("shake");
  progress(0, "");
  $("#btn").disabled = false;
}

async function deriveKey(username, password, salt, iterations) {
  const material = await crypto.subtle.importKey(
    "raw", new TextEncoder().encode(username + "\n" + password),
    "PBKDF2", false, ["deriveBits"]);
  return crypto.subtle.deriveBits(
    { name: "PBKDF2", hash: "SHA-256", salt, iterations }, material, 256);
}

async function tryOpen(keyBits) {
  const meta = await (await fetch("meta.json", { cache: "no-store" })).json();
  const indexCipher = await (await fetch("payload/index.bin")).arrayBuffer();
  const key = await crypto.subtle.importKey("raw", keyBits, "AES-GCM", false, ["decrypt"]);
  const plain = await crypto.subtle.decrypt(
    { name: "AES-GCM", iv: unb64(meta.indexIv) }, key, indexCipher);
  return JSON.parse(new TextDecoder().decode(plain));
}

function handToWorker(keyB64, index) {
  return new Promise((resolve) => {
    const target = navigator.serviceWorker.controller;
    if (!target) return resolve(false);
    const channel = new MessageChannel();
    channel.port1.onmessage = (e) => resolve(!!e.data.ok);
    target.postMessage({ type: "unlock", keyB64, index }, [channel.port2]);
    setTimeout(() => resolve(false), 4000);
  });
}

async function enter(keyBits, index) {
  const keyB64 = b64(keyBits);
  sessionStorage.setItem("eshu-key", keyB64);
  sessionStorage.setItem("eshu-index", JSON.stringify(index));
  sessionStorage.setItem("eshu-inside", "1");
  progress(100, "khul gaya aasmaan ✦");
  const ok = await handToWorker(keyB64, index);
  if (!ok) { fail("kuch atak gaya… page dobara kholo"); return; }
  const next = sessionStorage.getItem("eshu-next") || "index.html";
  sessionStorage.removeItem("eshu-next");
  setTimeout(() => location.replace(next), 350);
}

async function boot() {
  if (!("serviceWorker" in navigator) || !crypto.subtle) {
    fail("ye browser taala nahi khol payega — naya browser try karo");
    return;
  }
  await navigator.serviceWorker.register("sw.js");
  await navigator.serviceWorker.ready;
  if (!navigator.serviceWorker.controller) {
    // First visit: SW not controlling yet — reload once so it can serve
    // decrypted pages after unlock. Guard against loops.
    if (!sessionStorage.getItem("eshu-sw-boot")) {
      sessionStorage.setItem("eshu-sw-boot", "1");
      location.reload();
      return;
    }
  }
  // Remember where she was headed if the shell was served on an inner page.
  const here = location.pathname.split("/").pop() || "index.html";
  if (here !== "index.html" && here !== "") sessionStorage.setItem("eshu-next", here);

  // Resume: key already in this tab's session (e.g. SW restarted).
  const savedKey = sessionStorage.getItem("eshu-key");
  if (savedKey) {
    progress(40, "chaand nikal raha hai…");
    try {
      const bits = unb64(savedKey).buffer;
      const index = await tryOpen(bits);
      await enter(bits, index);
      return;
    } catch {
      sessionStorage.removeItem("eshu-key");
      sessionStorage.removeItem("eshu-index");
      sessionStorage.removeItem("eshu-inside");
      progress(0, "");
    }
  }

  $("#form").addEventListener("submit", async (e) => {
    e.preventDefault();
    const user = $("#user").value.trim().toLowerCase();
    const pass = $("#pass").value;
    $("#btn").disabled = true;
    if (user !== USERNAME) { fail("ye naam nahi hai… ek baar aur socho"); return; }
    if (!pass) { fail("chabi toh daalo"); return; }
    try {
      progress(25, "chabi ghuma raha hu…");
      const meta = await (await fetch("meta.json", { cache: "no-store" })).json();
      const bits = await deriveKey(user, pass, unb64(meta.salt), meta.iter);
      progress(65, "chaand nikal raha hai…");
      const index = await tryOpen(bits);
      progress(90, "taare jag rahe hain…");
      await enter(bits, index);
    } catch {
      fail("ye chabi nahi lagi… ek baar aur socho");
    }
  });
}

boot();
