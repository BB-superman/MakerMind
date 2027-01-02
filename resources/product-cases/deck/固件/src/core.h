#pragma once
#include <stdint.h>
#include <stddef.h>
#include <string.h>
#include <stdio.h>
#include <stdlib.h>

enum {KEY=1, MEDIA, WHEEL, WAIT};
struct Step {uint8_t type,mod; uint16_t code;};
struct Action {char label[7];uint8_t count;Step steps[32];};
struct Profile {Action a[12];uint8_t rgb[6][3];};
struct Config {
 uint32_t version,seq; uint16_t dim,sleep; uint8_t bright,breath;
 Profile p[3];uint32_t crc;
};
inline uint32_t checksum(const Config& c){
 uint32_t x=0xffffffff;
 for(size_t i=0;i<offsetof(Config,crc);i++){
  x^=((const uint8_t*)&c)[i];for(int j=0;j<8;j++) x=(x>>1)^((x&1)?0xedb88320u:0);
 }
 return ~x;
}
inline bool validStep(Step s){
 return (s.type==KEY&&s.code>=4&&s.code<=0x65)||
 (s.type==MEDIA&&!s.mod&&s.code&&s.code<=0x3ff)||
 (s.type==WHEEL&&!s.mod&&(s.code==1||s.code==255))||
 (s.type==WAIT&&!s.mod&&s.code&&s.code<=10000);
}
inline bool valid(const Config& c){
 if(c.version!=0x4d440101||c.crc!=checksum(c)||c.bright>100||c.breath>1||
 c.dim<5||c.sleep<=c.dim||c.sleep>3600)return false;
 for(auto &p:c.p)for(auto &a:p.a){
  if(!a.count||a.count>32||!a.label[0]||a.label[6])return false;
  for(int i=0;i<a.count;i++)if(!validStep(a.steps[i]))return false;
 }
 return true;
}
inline void defaults(Config& c){
 memset(&c,0,sizeof(c));c.version=0x4d440101;c.dim=30;c.sleep=300;c.bright=28;
 const char* names[3][6]={{"COPY","PASTE","UNDO","REDO","SHOT","LOCK"},{"SAVE","FIND","REPL","NOTE","RUN","TERM"},{"CUT","UNDO","IN","OUT","PLAY","EXPORT"}};
 const uint8_t keys[3][6]={{6,25,29,28,22,15},{22,9,11,56,62,53},{14,29,12,18,44,16}};
 const uint8_t mods[3][6]={{1,1,1,1,10,8},{1,1,1,1,0,1},{1,1,0,0,0,1}};
 for(int m=0;m<3;m++){
  auto &p=c.p[m];for(auto &a:p.a)a.count=1;
  for(int j=0;j<6;j++){
   strcpy(p.a[j].label,names[m][j]);p.a[j].steps[0]={KEY,mods[m][j],keys[m][j]};
   p.rgb[j][(m+2)%3]=230;p.rgb[j][m]=50+25*j;
  }
  const char* labels[]={"VOLUP","VOLDN","MUTE","NEXT","PREV","PLAY"};
  for(int j=0;j<6;j++)strcpy(p.a[6+j].label,labels[j]);
  p.a[6].steps[0]={MEDIA,0,233};p.a[7].steps[0]={MEDIA,0,234};
  p.a[8].steps[0]={MEDIA,0,226};p.a[11].steps[0]={MEDIA,0,205};
  p.a[9].steps[0]=m==0?Step{WHEEL,0,255}:m==1?Step{KEY,1,46}:Step{KEY,0,79};
  p.a[10].steps[0]=m==0?Step{WHEEL,0,1}:m==1?Step{KEY,1,45}:Step{KEY,0,80};
 }
 c.crc=checksum(c);
}
struct Button {
 bool raw=false,down=false,block=false;uint32_t edge=0;
 void init(bool v,uint32_t t){raw=down=block=v;edge=t;}
 int update(bool v,uint32_t t){
  if(v!=raw){raw=v;edge=t;}
  if(v==down||t-edge<5)return 0;
  down=v;if(block){if(!v)block=false;return 0;}return v?1:-1;
 }
};
struct Dial {
 int prev=3,sum=0;
 int tick(int v){
  static const int8_t q[]={0,-1,1,0,1,0,0,-1,-1,0,0,1,0,1,-1,0};
  if((prev^v)==3)sum=0;else sum+=q[prev*4+v];prev=v;
  if(abs(sum)<2)return 0;int result=sum>0?1:-1;sum=0;return result;
 }
};
struct Press {
 bool active=false,fired=false;uint32_t since=0;
 int tick(int event,uint32_t t){
  if(event==1){active=true;fired=false;since=t;}
  if(active&&!fired&&t-since>=800){fired=true;if(event<0)active=false;return 2;}
  if(event<0&&active){active=false;return fired?0:1;}return 0;
 }
};
struct Power {
 int mv=0,low=0,critical=0;bool fault=false;
 void sample(int v,bool plugged){
  fault=v<2200||v>4600;mv=fault?0:v;
  if(plugged||fault){low=critical=0;return;}
  if(v<=3500){if(low<3)low++;}else if(v>3600)low=0;
  if(v<=3300){if(critical<3)critical++;}else critical=0;
 }
};
struct Player {
 uint8_t fifo[16]={},head=0,n=0,pos=0,link=0,held=0;
 uint32_t due=0,failedAt=0;bool failing=false;
 bool push(uint8_t i){if(!link||i>=12||n>=16)return false;fifo[(head+n++)%16]=i;return true;}
 void clear(){n=head=pos=held=0;due=0;failing=false;}
 template<class Send> void stop(Send send){
  if(held)send(link,Step{held,0,0});
  clear();
 }
 template<class Send> void tick(const Profile& p,uint32_t t,Send send){
  if(!n||!link||((held||pos||due)&&int32_t(t-due)<0))return;
  const auto &a=p.a[fifo[head]];Step s=a.steps[pos];
  bool release=held;
  if(release)s={held,0,0};
  if(s.type!=WAIT&&!send(link,s)){
   if(!failing){failedAt=t;failing=true;}
   if(t-failedAt>=150){stop(send);link=0;}return;
  }
  failing=false;due=t+(s.type==WAIT?s.code:link==1?8:20);
  if(s.type!=WAIT&&!release){held=s.type;return;}
  held=0;if(++pos==a.count){head=(head+1)%16;--n;pos=0;}
 }
};
