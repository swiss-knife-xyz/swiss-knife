/** Our own bounded Geth JavaScript collector. ES5 syntax is intentional for
 * client tracer engines. This is fixed application code, never user input.
 * Only selected operations/memory slices cross the RPC boundary. */
export const STORAGE_JOURNAL_TRACER = `({
  version: 1, frames: [{id:0,parent:null,type:"ROOT",code:null,storage:null,error:false}],
  stack: [0], writes: [], hashes: [], steps: 0, partial: false, memoryBytes: 0, codeBytes: 0,
  limitSteps: 2000000, limitItems: 8192, limitMemory: 262144,
  word: function(v) { var s=v.toString(16); while(s.length<64)s="0"+s; return "0x"+s; },
  enter: function(frame) {
    if(this.frames.length>=4096 || this.stack.length>=128){this.partial=true;this.stack.push(-1);return;}
    var parent=this.stack[this.stack.length-1], id=this.frames.length;
    var kind=frame.getType(), target=toHex(frame.getTo());
    var owner=(kind=="DELEGATECALL"||kind=="CALLCODE") && parent>=0 ? this.frames[parent].storage : target;
    this.frames.push({id:id,parent:parent,type:kind,code:target,storage:owner,error:false}); this.stack.push(id);
  },
  exit: function(result) {
    var id=this.stack.pop(); if(id>=0 && result.getError())this.frames[id].error=true;
  },
  fault: function(log) { var id=this.stack[this.stack.length-1]; if(id>=0)this.frames[id].error=true; },
  step: function(log,db) {
    this.steps++; if(this.steps>this.limitSteps){this.partial=true;return;}
    var frame=this.stack[this.stack.length-1]; if(frame<0){this.partial=true;return;}
    if(log.getError()){this.frames[frame].error=true;this.partial=true;return;}
    var owner=toHex(log.contract.getAddress());
    if(frame==0){this.frames[0].storage=owner;this.frames[0].code=owner;}
    if(this.frames[frame].storage!=owner){this.frames[frame].storage=owner;}
    if(this.frames[frame].runtime===undefined){
      var runtime=toHex(db.getCode(toAddress(this.frames[frame].code)));
      var codeLength=(runtime.length-2)/2;
      if(codeLength<=49152 && this.codeBytes+codeLength<=524288){this.frames[frame].runtime=runtime;this.codeBytes+=codeLength;}
      else {this.frames[frame].runtime=null;this.partial=true;}
      if(runtime.slice(0,8)=="0xef0100"){this.partial=true;}
    }
    var op=log.op.toString();
    // Account lifecycle effects depend on the chain's fork rules and are not
    // an SSTORE journal. Retain the final diff but explicitly mark this scope.
    if(op=="SELFDESTRUCT"){this.partial=true;}
    if(op=="SSTORE" || op=="TSTORE") {
      if(this.writes.length>=this.limitItems){this.partial=true;return;}
      if(log.stack.length()<2){this.partial=true;return;}
      var slot=this.word(log.stack.peek(0));
      this.writes.push({order:this.steps,frame:frame,space:op=="TSTORE"?"transient":"persistent",address:owner,
        slot:slot,before:op=="SSTORE"?toHex(db.getState(log.contract.getAddress(),toWord(slot))):null,
        after:this.word(log.stack.peek(1)),pc:log.getPC()});
    } else if(op=="KECCAK256" || op=="SHA3") {
      if(this.hashes.length>=this.limitItems || log.stack.length()<2){this.partial=true;return;}
      var start=log.stack.peek(0), size=log.stack.peek(1);
      var offset=parseInt(start.toString(10),10), length=parseInt(size.toString(10),10);
      if(length>4096 || offset>16777216){this.partial=true;return;}
      if(this.memoryBytes+length>this.limitMemory){this.partial=true;return;}
      if(offset+length>log.memory.length()){this.partial=true;return;}
      this.memoryBytes+=length;
      this.hashes.push({order:this.steps,frame:frame,address:owner,input:toHex(log.memory.slice(offset,offset+length))});
    }
  },
  result: function(ctx) {
    this.frames[0].error=!!ctx.error;
    if(!this.frames[0].code){this.frames[0].code=toHex(ctx.to);this.frames[0].storage=toHex(ctx.to);}
    this.frames[0].type=ctx.type;
    return {version:1,frames:this.frames,writes:this.writes,hashes:this.hashes,steps:this.steps,partial:this.partial,
      transactionHash:toHex(ctx.txHash),blockHash:toHex(ctx.blockHash),transactionIndex:ctx.txIndex};
  }
})`;
