import assert from "node:assert/strict";
import test from "node:test";
import { PublicKey } from "@solana/web3.js";
import { availableActions } from "./lifecycle-options.ts";

const key = n => new PublicKey(Uint8Array.from({length:32},(_,i)=>(n+i+1)%255));
const panel = (overrides = {}) => ({
  governors:[key(1),key(2),key(3)], arbiters:[key(11),key(21),key(31)], signer:key(41), pending:PublicKey.default,
  epoch:1n, suspended:false, readyTime:0n, readySlot:0n, ...overrides,
});
const agreement = (overrides = {}) => ({
  project:new Uint8Array(32), client:key(51), freelancer:key(61), deadline:100n, reserve:500n, revision:2n,
  accepted:true, closed:false, cancellation:PublicKey.default, total:1000n, deposited:1000n, released:0n,
  refunded:0n, outstanding:1000n,
  items:[{amount:1000n,deposited:1000n,phase:"disputed",until:150n,opener:key(51),claim:new Uint8Array(32),
    votes:[0,0,0],award:0,appealed:false,response:new Uint8Array(32)}], ...overrides,
});
const choices = (state, council, actor, now=151n, approved=[]) => availableActions(
  state,council,actor,state.client,state.deadline,now,approved,0n);

test("only a participant can open, accept, fund, cancel, or close", () => {
  const council=panel(), client=key(51), freelancer=key(61);
  assert.deepEqual(availableActions(null,council,client,client,100n,1n,[],0n).map(x=>x.action),["open"]);
  assert.deepEqual(availableActions(null,council,freelancer,client,100n,1n,[],0n),[]);
  const notAccepted=agreement({accepted:false,items:[]});
  assert.deepEqual(choices(notAccepted,council,freelancer,1n).map(x=>x.action),["accept"]);
  assert.deepEqual(choices(agreement({items:[],outstanding:0n}),council,client).map(x=>x.action),["close"]);
});

test("only an unvoted panel member can vote on an expired disputed allocation", () => {
  const state=agreement(), council=panel(), arbiter=council.arbiters[0];
  assert.deepEqual(choices(state,council,arbiter).map(x=>x.action),["voteRefund","voteRelease"]);
  assert.deepEqual(choices(state,council,arbiter,149n),[]);
  const voted=agreement({items:[{...state.items[0],votes:[1,0,0]}]});
  assert.deepEqual(choices(voted,council,arbiter),[]);
  assert.deepEqual(choices(state,council,state.client),[]);
});

test("a suspended council and participants seated as arbiters receive no panel vote", () => {
  const state=agreement(), council=panel({suspended:true});
  assert.deepEqual(choices(state,council,council.arbiters[0]),[]);
  assert.deepEqual(choices(state,panel({arbiters:[state.client,key(21),key(31)]}),state.client),[]);
});

test("legacy inactivity review remains resolvable by the registered panel", () => {
  const state=agreement({items:[{...agreement().items[0],phase:"review",until:150n}]});
  assert.deepEqual(choices(state,panel(),panel().arbiters[0]).map(x=>x.action),["voteRefund","voteRelease"]);
});

test("appeal review is open only to unvoted arbiters during its bounded window", () => {
  const item={...agreement().items[0],phase:"appealed",until:200n,votes:[1,0,0],award:1,appealed:true};
  const state=agreement({items:[item]});
  const council=panel();
  const actions=choices(state,council,council.arbiters[1],199n);
  assert.deepEqual(actions.map(x=>x.action),["voteRefund","voteRelease"]);
  assert.equal(actions[0].label,"Appeal panel: vote to refund Client");
  assert.deepEqual(choices(state,council,council.arbiters[0],199n),[]);
  assert.deepEqual(choices(state,council,council.arbiters[1],200n),[]);
  assert.deepEqual(choices(state,council,state.client,199n),[]);
  assert.deepEqual(choices(state,council,state.client,200n).map(x=>x.action),["finalizeNoQuorum"]);
});

test("a final appealed award is executable without reopening the appeal window", () => {
  const item={...agreement().items[0],phase:"proposed",until:200n,votes:[2,2,2],award:2,appealed:true};
  const state=agreement({items:[item]});
  assert.deepEqual(choices(state,panel(),state.client,199n),[]);
  assert.equal(choices(state,panel(),state.client,200n)[0].action,"execute");
  assert.match(choices(state,panel(),state.client,200n)[0].label,/final appeal award/);
});

test("only recorded participants can offer and counter-confirm unresolved settlement", () => {
  const council = panel(), base = agreement({ items:[{ ...agreement().items[0], phase:"unresolved", until:0n }] });
  assert.deepEqual(choices(base,council,base.client).map(x=>x.action),["offerSettlement"]);
  assert.deepEqual(choices(base,council,council.arbiters[0]),[]);
  const offered = agreement({ items:[{ ...base.items[0], settlementOffered:true, opener:base.client,
    settlementClientAmount:300n, settlementFreelancerAmount:700n }] });
  assert.deepEqual(choices(offered,council,offered.client).map(x=>x.action),["offerSettlement"]);
  assert.deepEqual(choices(offered,council,offered.freelancer).map(x=>x.action),["confirmSettlement"]);
});

test("settled principal is not outstanding and can be closed", () => {
  const state = agreement({ outstanding:0n, items:[{ ...agreement().items[0], phase:"settled",
    settlementClientAmount:300n, settlementFreelancerAmount:700n }] });
  assert.deepEqual(choices(state,panel(),state.client).map(x=>x.action),["close"]);
});

test("partial settlement permits funding and paying later allocations", () => {
  const base = agreement({ items:[
    { ...agreement().items[0], phase:"settled", deposited:300n, settlementOffered:true,
      settlementClientAmount:100n, settlementFreelancerAmount:200n },
    { ...agreement().items[0], phase:"pending", amount:500n, deposited:0n },
  ], outstanding:500n, deposited:300n, total:1500n });
  assert.deepEqual(choices(base,panel(),base.client,1n).map(x=>x.action),["deposit","propose"]);
});
