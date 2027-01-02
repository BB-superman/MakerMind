#include <Arduino.h>
#include <Preferences.h>
#include <Wire.h>
#include <SPI.h>
#include "glyphs.h"

constexpr int nap=1, sound=21, cs=10;
constexpr uint8_t rtc=0x68, expander=0x20;
Preferences prefs;
struct Alarm { int hour,minute,mode; };
struct Settings { Alarm alarm[2]; };
Settings settings={{{7,0,0},{8,0,0}}};
uint8_t frame[240][50];
int clockFields[6]={2027,1,1,0,0,0};
int edit=-1, ringing=-1, snoozed=-1, validCount=0;
float samples[6][2]={};
bool good[6]={}, clockValid=false;
unsigned long snoozeAt, ringStart, lastMinute=~0UL;
uint8_t vcom=0, buttons=255;

bool put(uint8_t chip,uint8_t reg,uint8_t value){
  Wire.beginTransmission(chip);
  Wire.write(reg); Wire.write(value);
  return Wire.endTransmission()==0;
}
bool getBytes(uint8_t chip,uint8_t reg,uint8_t *dest,size_t count){
  Wire.beginTransmission(chip);Wire.write(reg);
  if(Wire.endTransmission() || Wire.requestFrom(chip,count)!=count)return false;
  Wire.readBytes(dest,count);
  return true;
}
int decimal(int v){return v/16*10+v%16;}
int bcd(int v){return v/10*16+v%10;}
int weekday(){
  static const int t[]={0,3,2,5,0,3,5,1,4,6,2,4};
  int m=clockFields[1], y=clockFields[0]-(m<3);
  return (y+y/4-y/100+y/400+t[m-1]+clockFields[2])%7;
}
int days(){
  static const int d[]={31,28,31,30,31,30,31,31,30,31,30,31};
  return d[clockFields[1]-1]+(clockFields[1]==2 && clockFields[0]%4==0);
}
void readTime(){
  uint8_t data[7],status;
  clockValid=false;
  if(!getBytes(rtc,0,data,7)||!getBytes(rtc,15,&status,1)||(status&128))return;
  int month=decimal(data[5]&31);
  if(month<1||month>12||data[2]&64)return;
  clockFields[0]=2000+decimal(data[6]);clockFields[1]=month;
  clockFields[2]=decimal(data[4]);clockFields[3]=decimal(data[2]);
  clockFields[4]=decimal(data[1]);clockFields[5]=decimal(data[0]);
  clockValid=clockFields[2]>=1 && clockFields[2]<=days() && clockFields[3]<24 && clockFields[4]<60;
}
void saveTime(){
  Wire.beginTransmission(rtc);Wire.write(0);Wire.write(0);
  Wire.write(bcd(clockFields[4]));Wire.write(bcd(clockFields[3]));Wire.write(weekday()+1);
  Wire.write(bcd(clockFields[2]));Wire.write(bcd(clockFields[1]));Wire.write(bcd(clockFields[0]%100));
  if(!Wire.endTransmission())put(rtc,15,0);
}
bool crc(uint8_t* b){
  uint8_t c=255;
  for(int j=0;j<2;j++){
    c^=b[j];
    for(int k=0;k<8;k++)c=(c&128)?(c<<1)^49:c<<1;
  }
  return c==b[2];
}
void sample(){
  static int slot=0;
  Wire.beginTransmission(0x44);Wire.write(0xfd);
  bool ok=!Wire.endTransmission();
  delay(11);
  uint8_t data[6];
  good[slot]=ok && Wire.requestFrom((uint8_t)0x44,(size_t)6)==6 && Wire.readBytes(data,6)==6 && crc(data)&&crc(data+3);
  if(good[slot]){
    samples[slot][0]=-45+175.0*(data[0]*256+data[1])/65535;
    samples[slot][1]=constrain(-6+125.0*(data[3]*256+data[4])/65535,0.,100.);
  }
  slot=(slot+1)%6;
  validCount=min(validCount+1,6);
}
void label(int x,int y,const char* s,int zoom){
  for(;*s;s++,x+=zoom*10)
    for(int row=0;row<16;row++)for(int col=0;col<10;col++)
      if(glyph[*s-32][row]&(1<<col))
        for(int a=0;a<zoom;a++)for(int b=0;b<zoom;b++){
          int px=x+col*zoom+a,py=y+row*zoom+b;
          if(px<400 && py<240)frame[py][px/8]&=~(1<<(px%8));
        }
}
void render(){
  memset(frame,255,sizeof frame);
  char buf[64];
  const char* week[]={"SUN","MON","TUE","WED","THU","FRI","SAT"};
  int mv=analogReadMilliVolts(3)*2;
  snprintf(buf,sizeof buf,"%04d-%02d-%02d %s   BAT %d/4 %s",clockFields[0],clockFields[1],clockFields[2],
    week[weekday()],constrain((mv-3250)/210,0,4),!(buttons&16)?"CHG":mv<3400?"LOW":"");
  label(10,2,buf,1);
  snprintf(buf,sizeof buf,"%02d:%02d",clockFields[3],clockFields[4]);
  label(8,18,clockValid || edit>=0?buf:"--:--",7);
  int n=0;float t=0,h=0;
  for(int i=0;i<6;i++)if(good[i]){n++;t+=samples[i][0];h+=samples[i][1];}
  if(n>=min(3,validCount) && n){
    t/=n;h/=n;
    snprintf(buf,sizeof buf,"%4.1fC %2.0f%%",t,h);
    label(12,124,buf,4);
    label(12,188,t<18?"COOL":t>28?"WARM":h<40?"DRY":h>65?"WET":"OK",1);
  }else label(12,134,"SENSOR --",3);
  const char* mode[]={"OFF","ONCE","DAILY","M-F"};
  for(int i=0;i<2;i++){
    auto alarm=settings.alarm[i];
    snprintf(buf,sizeof buf,"%d %02d:%02d %s",i+1,alarm.hour,alarm.minute,mode[alarm.mode]);
    label(12+i*192,211,buf,1);
  }
  const char* names[]={"YEAR","MONTH","DAY","HOUR","MIN","A1 H","A1 M","A1 MODE","A2 H","A2 M","A2 MODE"};
  label(124,186,ringing>=0?"ALARM":edit>=0?names[edit]:!clockValid?"SET TIME":snoozed>=0?"SNOOZE":"",2);
}
void refresh(bool full){
  vcom^=2;
  SPI.beginTransaction(SPISettings(1000000,LSBFIRST,SPI_MODE0));
  digitalWrite(cs,HIGH);delayMicroseconds(8);
  SPI.transfer(vcom|(full?1:0));
  if(full)for(int y=0;y<240;y++){
    SPI.transfer(y+1);
    for(auto byte:frame[y])SPI.transfer(byte);
    SPI.transfer(0);
  }
  SPI.transfer(0);delayMicroseconds(8);digitalWrite(cs,LOW);SPI.endTransaction();
}
void adjust(int delta){
  if(edit<0)return;
  int low[]={2000,1,1,0,0,0,0,0,0,0,0};
  int high[]={2099,12,days(),23,59,23,59,3,23,59,3};
  Alarm &a=settings.alarm[edit>=8];
  int &v=edit<5?clockFields[edit]:edit%3==2?a.hour:edit%3==0?a.minute:a.mode;
  v+=delta;
  if(v>high[edit])v=low[edit];
  if(v<low[edit])v=high[edit];
  clockFields[2]=min(days(),clockFields[2]);
}
void startAlarm(int i){
  ringing=i;ringStart=millis();put(expander,1,0xdf);
}
void stopAlarm(){
  ringing=-1;ledcWrite(0,0);put(expander,1,255);
}
void setup(){
  Wire.begin(4,5,100000);
  pinMode(nap,INPUT_PULLUP);
  put(expander,1,255);put(expander,3,0xdf);
  ledcSetup(0,4000,8);ledcAttachPin(sound,0);stopAlarm();
  pinMode(cs,OUTPUT);digitalWrite(cs,LOW);
  SPI.begin(6,-1,7,-1);
  prefs.begin("dew",false);
  if(prefs.getBytesLength("alarms")==sizeof settings)prefs.getBytes("alarms",&settings,sizeof settings);
  readTime();sample();render();refresh(true);
}
void loop(){
  static unsigned long sampled=millis(),tick=0,screen=0,down=0;
  static uint8_t last=255;
  static bool dirty=false;
  unsigned long now=millis();
  if(now-sampled>=10000){sampled=now;sample();}
  if(now-tick>=500){
    tick=now;
    if(edit<0)readTime();
    unsigned long key=(clockFields[2]*24+clockFields[3])*60+clockFields[4];
    if(clockValid && edit<0 && key!=lastMinute){
      lastMinute=key;dirty=true;
      for(int i=0;i<2;i++){
        auto &a=settings.alarm[i];
        if(a.mode && a.hour==clockFields[3] && a.minute==clockFields[4] &&
           (a.mode!=3 || (weekday()>0 && weekday()<6))){
          startAlarm(i);
          if(a.mode==1){a.mode=0;prefs.putBytes("alarms",&settings,sizeof settings);}
        }
      }
    }
    if(!clockValid)dirty=true;
  }
  if(snoozed>=0 && (int32_t)(now-snoozeAt)>=0){startAlarm(snoozed);snoozed=-1;dirty=true;}
  uint8_t value=255;
  if(getBytes(expander,0,&value,1)){
    const uint8_t presses=last & ~buttons & ~value;
    if(value==buttons){
      if(presses&1){
        edit++;
        if(edit==5)saveTime();
        if(edit==11){edit=-1;prefs.putBytes("alarms",&settings,sizeof settings);readTime();}
      }
      if(presses&2)adjust(1);
      if(presses&4)adjust(-1);
      if(presses)dirty=true;
      last=buttons;
    }
    buttons=value;
  }
  if(ringing>=0){
    if(!digitalRead(nap) && !down)down=now;
    const unsigned long elapsed=now-ringStart;
    if(elapsed>=120000 || (down && now-down>=2000)){stopAlarm();down=0;dirty=true;}
    else if(down && digitalRead(nap)){
      if(now-down>30){snoozed=ringing;snoozeAt=now+300000;stopAlarm();dirty=true;}
      down=0;
    }else ledcWrite(0,elapsed%1000<500?10+min(elapsed,30000UL)*118/30000:0);
  }
  if(now-screen>=500 || dirty){screen=now;if(dirty)render();refresh(dirty);dirty=false;}
  delay(28);
}
