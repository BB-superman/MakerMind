#include "transport.h"
#include "storage.h"
#include "panel.h"
constexpr uint8_t pins[]={1,2,4,5,6,15,12,17};
constexpr uint8_t enc[]={10,11,13,14};
Button btn[8];Dial dial[2];Press rightPress;
Power powerState;
uint32_t activity,lastFrame,lastSample,lastEpoch,modeTime;
bool modeDirty=false;
uint8_t neutral[3]={};
void cancelOutput(){
 if(player.link&&player.held)neutral[player.link]|=1<<player.held;
 player.stop(transmit);
}
bool flushNeutral(uint8_t route){
 if(!route)return false;
 for(uint8_t i=1;i<=3;i++)if(neutral[route]&(1<<i)){
  if(route==2&&!subscribed(i))continue;
  if(!transmit(route,Step{i,0,0}))return false;
  neutral[route]&=~(1<<i);
 }
 return true;
}
volatile bool suspended=false;
void usbEvent(void*,esp_event_base_t,int32_t e,void*){
 suspended=e==ARDUINO_USB_SUSPEND_EVENT;
 if(suspended||e==ARDUINO_USB_STOPPED_EVENT)digitalWrite(21,LOW);
}
int phases(int i){return digitalRead(enc[i*2])*2+digitalRead(enc[2*i+1]);}
void sample(bool pg){
 uint32_t total=0;
 analogReadMilliVolts(7);
 for(int i=0;i<12;i++)total+=analogReadMilliVolts(7);
 powerState.sample((total*133+198)/396,pg);
 if(ble&&connected)ble->setBatteryLevel(constrain((powerState.mv-3300)/9,0,100));
}
void screen(bool off){
 if(!frames)return;
 Frame f={};f.m=mode;f.link=player.link;f.off=off;f.warn=powerState.low>=3;
 f.charge=!digitalRead(38)&&!digitalRead(18);f.config=editing;
 f.fault=powerState.fault||!storage;f.level=constrain((powerState.mv-3230)/180,0,5);
 f.brightness=cfg.bright;f.breath=cfg.breath;
 for(int i=0;i<6;i++)strcpy(f.names[i],cfg.p[mode].a[i].label);
 memcpy(f.colors,cfg.p[mode].rgb,sizeof(f.colors));
 xQueueOverwrite(frames,&f);
}
void sleepNow(){
 player.stop(transmit);screen(true);
 for(int i=0;i<100&&!dark;i++)delay(1);
 digitalWrite(16,LOW);digitalWrite(21,LOW);
 uint64_t mask=0;for(int i=0;i<6;i++)if(digitalRead(pins[i]))mask|=1ULL<<pins[i];
 if(!mask||esp_sleep_enable_ext1_wakeup(mask,ESP_EXT1_WAKEUP_ANY_LOW)!=ESP_OK){esp_sleep_enable_timer_wakeup(60000000ULL);}
 esp_deep_sleep_start();
}
void diagnostics(){
 port.printf("MD1 mode=%u link=%u battery_mV=%d input=%d charging=%d storage=%d display=%d rgb=%d off=%d seq=%lu\r\n",
 mode,player.link,powerState.mv,!digitalRead(38),!digitalRead(18),storage,screenOK,lightsOK,dark,(unsigned long)cfg.seq);
}
void setup(){
 pinMode(16,OUTPUT);digitalWrite(16,LOW);
 pinMode(18,INPUT_PULLUP);pinMode(38,INPUT_PULLUP);
 for(auto pin:pins)pinMode(pin,INPUT_PULLUP);
 for(auto pin:enc)pinMode(pin,INPUT_PULLUP);
 analogSetPinAttenuation(7,ADC_6db);
 USB.onEvent(usbEvent);startUSB();loadConfig();
 frames=xQueueCreate(1,sizeof(Frame));
 if(frames&&xTaskCreatePinnedToCore(refresh,"panel",6144,nullptr,1,nullptr,0)!=pdPASS){vQueueDelete(frames);frames=nullptr;}
 sample(!digitalRead(38));
 if(powerState.critical){
  for(int i=0;i<2;i++){delay(100);sample(!digitalRead(38));}
  if(powerState.critical>=3)sleepNow();
 }
 bool resetPairing=false;
 if(!digitalRead(12)&&!digitalRead(17)){
  uint32_t begin=millis();
  while(!digitalRead(12)&&!digitalRead(17)&&millis()-begin<5000)delay(10);
  resetPairing=millis()-begin>=5000;
 }
 startRadio(resetPairing);
 activity=lastSample=millis();lastFrame=activity-100;
 for(int i=0;i<8;i++)btn[i].init(!digitalRead(pins[i]),activity);
 for(int i=0;i<2;i++)dial[i].prev=phases(i);
}
void loop(){
 uint32_t now=millis();
 bool pg=!digitalRead(38),usb=pg&&bool(USB);
 digitalWrite(21,usb&&!suspended);
 if(advertise){advertise=false;BLEDevice::startAdvertising();}
 uint8_t route=usb?(suspended?0:1):(subscribed(1)?2:0);
 if(route!=player.link||(route==2&&lastEpoch!=epoch)){
  cancelOutput();player.link=route;lastEpoch=epoch;
  rightPress.active=false;
  if(route)neutral[route]=14;
 }
 bool open=flushNeutral(route);
 if(connected&&route!=2&&neutral[2])flushNeutral(2);
 exchange(usb&&!suspended,now);
 if(editing)activity=now;
 if(now-lastSample>=10000){lastSample=now;sample(pg);}
 if(!pg&&powerState.critical>=3){sleepNow();delay(20);return;}
 bool any=false;
 auto push=[&](int i){activity=now;if(!editing&&open)player.push(i);};
 for(int i=0;i<8;i++){
  int e=btn[i].update(!digitalRead(pins[i]),now);any|=btn[i].down;
  if(e)activity=now;
  if(i<7&&e==1)push(i==6?8:i);
  if(i==7){
   int a=rightPress.tick(e,now);
   if(a==1)push(11);
   if(a==2&&!editing){
    cancelOutput();mode=(mode+1)%3;modeDirty=true;modeTime=activity=now;
   }
  }
 }
 for(int i=0;i<2;i++){int step=dial[i].tick(phases(i));if(step)push((i?9:6)+(step<0));}
 if(modeDirty&&!player.n&&now-modeTime>=1000){
  if(storage&&nv.putUChar("mode",mode)!=1)storage=false;
  modeDirty=false;
 }
 if(open){
  player.tick(cfg.p[mode],now,transmit);
  if(!player.link)neutral[route]=14;
 }
 if(player.n||any)activity=now;
 if(now-lastFrame>=100){
  lastFrame=now;screen((pg&&(suspended||(!usb&&!connected)))||now-activity>=cfg.dim*1000UL);
 }
 if(!pg&&!any&&!player.n&&!editing&&now-activity>=cfg.sleep*1000UL)sleepNow();
 delay(1);
}
