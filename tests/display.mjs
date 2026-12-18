import assert from 'node:assert/strict';
import {screenKeeper} from '../web/display.js';

const page=new EventTarget(), life=new EventTarget();
function show(visible){
  page.visibilityState=visible?'visible':'hidden';
  page.dispatchEvent(new Event('visibilitychange'));
}
const tick=()=>new Promise(r=>setImmediate(r));
show(true);
const messages=[];
const native=screenKeeper({postMessage:m=>messages.push(m)},page,{},life);
native(true);native(true);show(false);show(true);
life.dispatchEvent(new Event('pagehide'));
life.dispatchEvent(new Event('pageshow'));
native(false);
assert.deepEqual(messages,['display:on','display:off','display:on','display:off','display:on','display:off']);

const pending=[],held=[];
function grant(){
  const lock=new EventTarget();
  lock.release=async()=>{
    assert.ok(!lock.released);
    lock.released=true;
    lock.dispatchEvent(new Event('release'));
  };
  held.push(lock);
  pending.shift()(lock);
}
const web=screenKeeper(null,page,{wakeLock:{request:type=>{
  assert.equal(type,'screen');
  return new Promise(resolve=>pending.push(resolve));
}}},life);
web(true);web(true);
assert.equal(pending.length,1);
show(false);grant();await tick();
assert.ok(held[0].released);
show(true);grant();await tick();
assert.ok(!held[1].released);
web(false);assert.ok(held[1].released);
web(true);grant();await tick();
await held[2].release();
show(false);show(true);grant();await tick();
life.dispatchEvent(new Event('pagehide'));
assert.ok(held[3].released);
life.dispatchEvent(new Event('pageshow'));
web(false);grant();await tick();
assert.ok(held[4].released);
const fail=screenKeeper(null,page,{wakeLock:{request:async()=>{throw Error('not allowed')}}},life);
fail(true);await tick();fail(false);
const unsupported=screenKeeper(null,page,{},life);
unsupported(true);unsupported(false);
console.log('Display hold, pause, hide, restore, late grant, OS release, denied and unsupported passed.');
