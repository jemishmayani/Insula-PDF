// Hindi, Gujarati and other Indian letters are drawn in pieces, and Word, LibreOffice and Chrome write the real words beside those pieces (ActualText).
// PDF.js does not read them, so searching, copying and every export got scrambled words. This teaches its text reader to use them.
export function actualText(t) {
  const put = (a, b) => { if (t.split(a).length !== 2) throw new Error('PDF.js has changed: look at tools/actual.mjs again. Not found once: ' + a.slice(0, 80)); t = t.replace(a, () => b); };
  put('spaceInFlowMax:0,trackingSpaceMin:1/0', 'spaceInFlowMax:0,mc:[],hold:null,real:"",trackingSpaceMin:1/0'); // mc: the marked parts that are open, 1 where real words were given. hold: what was drawn since then
  put('w.items.push(runBidiTransform(j))', '(j.hold||w.items).push(runBidiTransform(j))'); put('w.items.push({str:" "', '(j.hold||w.items).push({str:" "'); put('w.items.push({str:"",dir', '(j.hold||w.items).push({str:"",dir');
  put('function closePendingMarkedContentItems(', `function realStart(p){let d=p;if(d instanceof Name)d=n.get("Properties")?.get?.(d.name);let s=d instanceof Dict?d.get("ActualText"):null;s="string"==typeof s?stringToPDFString(s):"";const on=!j.hold&&!!s.replace(/[\\s\\u00ad\\u0000]/g,"");j.mc.push(on?1:0);if(on){j.hold=[];j.real=s}}
function realEnd(){if(j.mc.pop()||0)realFlush(!0)}
function realFlush(ok){const l=j.hold;if(!l)return;j.hold=null;let a=0;while(a<l.length&&!l[a].str.trim())w.items.push(l[a++]);const q=l.slice(a);if(!q.length)return;const f=q[0],e=q[q.length-1],m=f.transform,z=Math.hypot(m[0],m[1])||1,x=(e.transform[4]-m[4])*m[0]/z+(e.transform[5]-m[5])*m[1]/z,y=Math.abs((e.transform[4]-m[4])*m[1]/z-(e.transform[5]-m[5])*m[0]/z);
if(!ok||x<-f.height*.5||y>f.height*.6||q.some((i,k)=>i.hasEOL&&k<q.length-1)){w.items.push(...q);return}f.str=j.real;f.width=Math.max(f.width,x+e.width);f.hasEOL=e.hasEOL;w.items.push(f);j.width||=1;resetLastChars();saveLastChar(/\\s$/.test(j.real)?" ":"a")}
function closePendingMarkedContentItems(`);
  put('ascent:e.ascent,descent:e.descent,vertical:e.vertical}', 'ascent:e.ascent,descent:e.descent,vertical:e.vertical,name:String(e.name||""),bold:!(!e.bold&&!e.black),italic:!!e.italic}'); // exports keep bold and italic words
  // The pieces may carry any letter, a space or an accent too, so inside such a part each one counts with its real width.
  put('if(!c&&l.isWhitespace)', 'if(!c&&!j.hold&&l.isWhitespace)'); put('l.isZeroWidthDiacritic&&(h=0)', 'l.isZeroWidthDiacritic&&!j.hold&&(h=0)');
  put('case Or:flushTextContentItem();', 'case Or:flushTextContentItem();realStart(y[1]);'); put('case Rr:flushTextContentItem();', 'case Rr:flushTextContentItem();realStart();'); put('case Dr:flushTextContentItem();', 'case Dr:flushTextContentItem();realEnd();');
  put('flushTextContentItem();closePendingMarkedContentItems();enqueueChunk();e()}', 'flushTextContentItem();realFlush(!1);closePendingMarkedContentItems();enqueueChunk();e()}'); return t;
}
