#pragma once
#include "core.h"
inline int selectBank(const Config& a,const Config& b){
 return valid(a)?(valid(b)&&int32_t(b.seq-a.seq)>0?1:0):(valid(b)?1:-1);
}
inline int number(char *s,int maxval){
 if(!s||!*s)return -1;int val=0;
 for(;*s;s++){if(*s<'0'||*s>'9')return -1;val=val*10+*s-'0';if(val>maxval)return -1;}
 return val;
}
inline bool edit(Config &c,char *line){
 char *state=nullptr;auto next=[&](){return strtok_r(nullptr," ",&state);};
 char *cmd=strtok_r(line," ",&state);if(!cmd)return false;
 if(!strcmp(cmd,"POWER")){
  int dim=number(next(),3599),sleep=number(next(),3600),bright=number(next(),100),breath=number(next(),1);
  if(dim<5||sleep<=dim||bright<0||breath<0||next())return false;
  c.dim=dim;c.sleep=sleep;c.bright=bright;c.breath=breath;return true;
 }
 int m=number(next(),2),i=number(next(),11);if(m<0||i<0)return false;
 if(!strcmp(cmd,"RGB")&&i<6){
  uint8_t color[3];for(auto &v:color){int x=number(next(),255);if(x<0)return false;v=x;}
  if(next())return false;memcpy(c.p[m].rgb[i],color,3);return true;
 }
 if(strcmp(cmd,"SET"))return false;
 char *name=next();if(!name||strlen(name)>6)return false;
 for(char *p=name;*p;p++)if(!((*p>='A'&&*p<='Z')||(*p>='0'&&*p<='9')))return false;
 Action a={};strcpy(a.label,name);
 while(char *t=next()){
  if(a.count==32)return false;
  int type=number(t,4),mod=number(next(),255),code=number(next(),10000);
  if(type<1||mod<0||code<0)return false;
  Step s={(uint8_t)type,(uint8_t)mod,(uint16_t)code};
  if(!validStep(s))return false;a.steps[a.count++]=s;
 }
 if(!a.count)return false;c.p[m].a[i]=a;return true;
}
