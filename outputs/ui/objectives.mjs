// The fights a team can rehearse. pit is in board pixels (1 pixel = 12.5 map units).
export const KINDS={
 dragon:{kind:'dragon',name:'Third dragon',it:'dragon',mark:'DRAGON',pit:[804,823]},
 grubs:{kind:'grubs',name:'Void Grubs',it:'Void Grubs',mark:'GRUBS',pit:[401,338]},
 baron:{kind:'baron',name:'First Baron',it:'Baron',mark:'BARON',pit:[401,338]}
}
export const NEAR=4200*.08 // Close enough to join the fight.
// n is 1 level, 2 us ahead, 0 us behind. Dragons are counted for dragon, gold for the others.
export const score=(kind,n)=>kind==='dragon'?(n===1?'Dragons level, 1–1':n===2?'Cloud9 ahead, 2–0':'Cloud9 behind, 0–2'):n===1?'Gold about level':n===2?'Cloud9 ahead in gold':'Cloud9 behind in gold'
