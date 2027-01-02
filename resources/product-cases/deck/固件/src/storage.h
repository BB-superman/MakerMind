#pragma once
#include "config.h"
Preferences nv;
Config cfg,stage,check;
int bank=-1;
bool storage=false,editing=false;
uint32_t lastEdit=0;
uint8_t mode=0;
Player player;
void cancelOutput();
const char* slot(int i){return i?"bank1":"bank0";}
void loadConfig(){
 storage=nv.begin("makerdeck",false,"deckdata");
 if(storage){
  if(nv.getBytesLength("bank0")==sizeof(cfg))nv.getBytes("bank0",&cfg,sizeof(cfg));
  if(nv.getBytesLength("bank1")==sizeof(stage))nv.getBytes("bank1",&stage,sizeof(stage));
  mode=nv.getUChar("mode",0)%3;
 }
 bank=selectBank(cfg,stage);
 if(bank==1)cfg=stage;
 if(bank<0)defaults(cfg);
}
bool commitConfig(){
 if(!storage)return false;
 stage.seq=cfg.seq+1;stage.crc=checksum(stage);
 int target=bank==0?1:0;
 if(!valid(stage)||nv.putBytes(slot(target),&stage,sizeof(stage))!=sizeof(stage))return false;
 if(nv.getBytes(slot(target),&check,sizeof(check))!=sizeof(check)||!valid(check)||memcmp(&check,&stage,sizeof(check)))return false;
 bank=target;cfg=stage;return true;
}
void diagnostics();
bool command(char *s){
 if(!strcmp(s,"STATUS")){diagnostics();return true;}
 if(!strcmp(s,"HELLO")){port.println("MakerDeck-Mini/1");return true;}
 if(!strcmp(s,"BEGIN")||!strcmp(s,"DEFAULT")){
  cancelOutput();editing=true;stage=cfg;
  if(*s=='D')defaults(stage);return true;
 }
 if(!editing)return false;
 if(!strcmp(s,"ABORT")){editing=false;return true;}
 if(!strcmp(s,"COMMIT")){editing=false;return commitConfig();}
 return edit(stage,s);
}
void exchange(bool usb,uint32_t t){
 static char line[600];static unsigned len=0;static bool bad=false;
 if(!usb||!port||t-lastEdit>15000){editing=false;bad=false;len=0;if(!usb||!port)return;}
 for(int budget=96;budget--&&port.available();){
  int ch=port.read();lastEdit=t;
  if(ch=='\r')continue;
  if(ch=='\n'){
   line[len]=0;bool ok=!bad&&command(line);
   if(!ok)editing=false;
   port.println(ok?"OK":"ERR");len=0;bad=false;
  }else if(ch<32||ch>126||len>=sizeof(line)-1)bad=true;
  else line[len++]=ch;
 }
}
