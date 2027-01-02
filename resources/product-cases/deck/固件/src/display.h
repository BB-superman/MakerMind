#pragma once
#include "core.h"
struct Frame{
 uint8_t m,link,level,brightness;bool warn,charge,off,config,fault,breath;
 char names[6][7];uint8_t colors[6][3];
};
inline void pixels(const Frame& f,uint8_t *out,uint32_t now){
 memset(out,0,36);
 unsigned scale=f.warn&&f.brightness>8?8:f.brightness;
 if(f.breath){unsigned phase=now%3000;scale=scale*(300+(phase>1500?3000-phase:phase))/1800;}
 if(f.off)return;
 for(int i=0;i<6;i++){
  out[i*6+2]=f.colors[i][0]*scale/100;
  out[i*6]=f.colors[i][1]*scale/100;
  out[i*6+4]=f.colors[i][2]*scale/100;
 }
}
inline void render(const Frame& f,uint8_t* screen){
 static const uint8_t font[][5]={
 {62,65,65,65,62},{0,66,127,64,0},{98,81,73,73,70},{34,65,73,73,54},{24,20,18,127,16},
 {39,69,69,69,57},{60,74,73,73,48},{1,113,9,5,3},{54,73,73,73,54},{6,73,73,41,30},
 {126,9,9,9,126},{127,73,73,73,54},{62,65,65,65,34},{127,65,65,34,28},{127,73,73,73,65},
 {127,9,9,9,1},{62,65,73,73,122},{127,8,8,8,127},{0,65,127,65,0},{32,64,65,63,1},
 {127,8,20,34,65},{127,64,64,64,64},{127,2,12,2,127},{127,4,8,16,127},{62,65,65,65,62},
 {127,9,9,9,6},{62,65,81,33,94},{127,9,25,41,70},{38,73,73,73,50},{1,1,127,1,1},
 {63,64,64,64,63},{31,32,64,32,31},{127,32,24,32,127},{99,20,8,20,99},{3,4,120,4,3},{97,81,73,69,67}};
 memset(screen,0,1024);if(f.off)return;
 auto text=[&](int x,int row,const char* p){
  for(;*p&&x<=123;++p,x+=6){
   int k=*p>='A'&&*p<='Z'?*p-'A'+10:*p>='0'&&*p<='9'?*p-'0':-1;
   if(k>=0)memcpy(screen+128*row+x,font[k],5);
  }
 };
 text(1,0,f.m==0?"OFFICE":f.m==1?"CODE":"EDIT");
 text(48,0,f.config?"CFG":f.link==1?"USB":f.link==2?"BLE":"WAIT");
 if(f.fault)text(86,0,"CHECK");else if(f.warn)text(86,0,"LOW");
 else {if(f.charge)text(74,0,"CHG");for(int i=0;i<5;i++)memset(screen+96+i*6,i<f.level?127:65,5);}
 memset(screen+128,1,128);
 for(int i=0;i<6;i++)text(3+i%3*42+(6-strlen(f.names[i]))*3,3+i/3*3,f.names[i]);
 for(int y=2;y<8;y++)screen[y*128+42]=screen[y*128+84]=85;
 memset(screen+128*4,128,128);
}
