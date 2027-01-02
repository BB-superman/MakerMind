#pragma once
#include "display.h"
QueueHandle_t frames;
volatile bool dark=false,screenOK=false,lightsOK=false;
constexpr uint8_t OLED=0x3d,LED=0x3c;
bool writeBus(uint8_t addr,uint8_t control,const uint8_t *p,int n){
 Wire.beginTransmission(addr);Wire.write(control);
 bool ok=Wire.write(p,n)==(size_t)n;
 return Wire.endTransmission()==0&&ok;
}
bool reg(uint8_t a,uint8_t b){return writeBus(LED,a,&b,1);}
bool panel(uint8_t cmd){return writeBus(OLED,0,&cmd,1);}
void refresh(void*){
 Wire.begin(8,9,400000);Wire.setTimeOut(12);
 uint8_t init[]={0xae,0xd5,0x80,0xa8,63,0xd3,0,0x40,0x8d,0x14,0x20,0,0xa1,0xc8,0xda,0x12,0x81,0x7f,0xd9,0xf1,0xdb,0x40,0xa4,0xa6,0xaf};
 uint8_t bounds[]={0x21,0,127,0x22,0,7},enable[36]={};
 for(int i=0;i<36;i+=2)enable[i]=1;
 Frame f={};uint8_t image[1024],last[1024]={},rgb[36],old[36]={};
 bool oled=false,led=false;uint32_t retry=0;
 for(;;){
  if(!xQueueReceive(frames,&f,pdMS_TO_TICKS(150)))continue;
  if(f.off){
   if(!dark){digitalWrite(16,LOW);if(oled)panel(0xae);led=oled=false;dark=true;}
   continue;
  }
  dark=false;
  if((!led||!oled)&&int32_t(millis()-retry)>=0){
   retry=millis()+1500;
   if(!oled){oled=writeBus(OLED,0,init,sizeof(init));memset(last,255,1024);}
   // AD is grounded. Only enable the LED bus when a separate OLED is confirmed.
   if(!led&&oled){
    digitalWrite(16,HIGH);delay(2);
    led=reg(0,0)&&writeBus(LED,0x26,enable,36)&&reg(0x25,0)&&reg(0,1);
    memset(old,255,36);if(!led)digitalWrite(16,LOW);
   }
  }
  if(oled){
   render(f,image);
   if(memcmp(image,last,1024)){
    oled=writeBus(OLED,0,bounds,sizeof(bounds));
    for(int i=0;i<1024&&oled;i+=64)oled=writeBus(OLED,0x40,image+i,64);
    if(oled)memcpy(last,image,1024);
   }
  }
  if(led){
   pixels(f,rgb,millis());
   if(memcmp(rgb,old,36)){
    led=writeBus(LED,1,rgb,36)&&reg(0x25,0);
    if(led)memcpy(old,rgb,36);else digitalWrite(16,LOW);
   }
  }
  if(!oled&&led){digitalWrite(16,LOW);led=false;}
  screenOK=oled;lightsOK=led;
  if(!oled&&!led&&int32_t(millis()-retry)>=-1500&&int32_t(millis()-retry)<-1400){Wire.end();delay(5);Wire.begin(8,9,400000);Wire.setTimeOut(12);}
 }
}
