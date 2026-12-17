export const roster=[
  {name:'Iron Man',detail:'Powered flight · repulsor blast',color:'#f43d30',attack:'Repulsor',cooldown:.32,
    hint:'Space  Ascend   /   Ctrl  Descend   /   Shift  Boost   /   F  Repulsor'},
  {name:'Hulk',detail:'Super leap · ground smash',color:'#78be64',attack:'Smash',cooldown:1.18,
    hint:'Space  Leap   /   F  Ground smash   /   G  Lift or throw'},
  {name:'Captain America',detail:'Returning shield · super soldier',color:'#73bfdc',attack:'Shield',cooldown:1.04,
    hint:'F  Throw shield   /   Shift  Sprint   /   Space  Jump'},
  {name:'Black Widow',detail:'Widow’s Bite · evasive roll',color:'#d98353',attack:'Widow’s Bite',cooldown:.58,
    hint:'F  Widow’s Bite   /   Ctrl  Dodge roll   /   Shift  Sprint'},
] as const;
export type Kit=typeof roster[number];
