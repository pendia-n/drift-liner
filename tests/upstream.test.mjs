import test from 'node:test';
import assert from 'node:assert/strict';
import {riverReach,riverElevation,raceSpeed,upstreamSlip} from '../src/river-flow.js';
test('upstream occupies only the final 600 units of each cycle',()=>{assert.equal(riverReach(4700).name,'Flat water');assert.equal(riverReach(5000).name,'Upstream');assert.equal(riverElevation(5400),0);assert(Math.abs(riverElevation(5399))<.001)});
test('unattended boat slips backward, while paddling makes progress',()=>{assert(raceSpeed(5500/11,0,false,false)<0);assert(raceSpeed(5500/11,0,true,false)>0);assert.equal(upstreamSlip(3.9,5000,false,.1),4);assert.equal(upstreamSlip(3,5000,true,.1),0)});
