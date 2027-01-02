#pragma once
#include <algorithm>
#include <cstdint>
#include <cstdio>
#include <cstring>
#include <ctime>
using std::min;
#define constrain(x,l,h) std::clamp((x),(l),(h))
constexpr int INPUT_PULLUP=0, OUTPUT=1, HIGH=1, LOW=0, LSBFIRST=1, SPI_MODE0=0;
namespace host {
  inline unsigned long now=0;
  inline time_t base=0;
  inline int keys=255, top=1, battery=3800, duty=0;
  inline bool invalid=false, fault=false;
  inline float temperature=24, humidity=48;
  inline uint8_t lcd[240][50];
  inline int packed(int n){return n/10*16+n%10;}
  inline int number(int n){return n/16*10+n%16;}
  inline void sensorWord(uint8_t *p,int raw){
    p[0]=raw>>8;
    p[1]=raw;
    uint8_t crc=255;
    for(int i=0;i<2;i++){
      crc^=p[i];
      for(int bit=0;bit<8;bit++)crc=(crc<<1)^((crc&128)?0x31:0);
    }
    p[2]=crc;
  }
}
inline unsigned long millis(){return host::now;}
inline void delay(unsigned long){}
inline void delayMicroseconds(int){}
inline void pinMode(int,int){}
inline void digitalWrite(int,int){}
inline int digitalRead(int){return host::top;}
inline int analogReadMilliVolts(int){return host::battery/2;}
inline void ledcSetup(int,int,int){}
inline void ledcAttachPin(int,int){}
inline void ledcWrite(int,int duty){host::duty=duty;}
struct Preferences {
  uint8_t stored[64]{};
  size_t length=0;
  void begin(const char*,bool){}
  size_t getBytesLength(const char*){return length;}
  void putBytes(const char*,const void* data,size_t n){
    if(n<=sizeof stored){memcpy(stored,data,n);length=n;}
  }
  void getBytes(const char*,void* data,size_t n){memcpy(data,stored,min(length,n));}
};
struct Bus {
  uint8_t tx[10]{},rx[10]{};
  int address=0,count=0;
  void begin(int,int,int){}
  void beginTransmission(int a){address=a;count=0;}
  void write(int value){tx[count++]=value;}
  int endTransmission(){
    using namespace host;
    if(address==0x68 && count==8){
      tm t{};
      t.tm_year=100+number(tx[7]);
      t.tm_mon=number(tx[6])-1;
      t.tm_mday=number(tx[5]);
      t.tm_hour=number(tx[3]);
      t.tm_min=number(tx[2]);
      base=_mkgmtime(&t)-now/1000;
    }
    if(address==0x68 && count==2 && tx[0]==15)invalid=false;
    return 0;
  }
  size_t requestFrom(uint8_t chip,size_t n){
    using namespace host;
    if(chip==0x20)rx[0]=keys;
    else if(chip==0x68 && tx[0]==15)rx[0]=invalid?128:0;
    else if(chip==0x68){
      time_t current=base+now/1000;
      auto t=gmtime(&current);
      if(!t)return 0;
      rx[0]=packed(t->tm_sec);
      rx[1]=packed(t->tm_min);
      rx[2]=packed(t->tm_hour);
      rx[4]=packed(t->tm_mday);
      rx[5]=packed(t->tm_mon+1);
      rx[6]=packed(t->tm_year-100);
    }else if(chip==0x44){
      sensorWord(rx,(temperature+45)*65535/175);
      sensorWord(rx+3,(humidity+6)*65535/125);
      if(fault)rx[5]^=1;
    }else return 0;
    return n;
  }
  size_t readBytes(uint8_t *data,size_t n){memcpy(data,rx,n);return n;}
} Wire;
struct SPISettings { SPISettings(int,int,int){} };
struct Screen {
  int offset,row;
  bool full;
  void begin(int,int,int,int){}
  void beginTransaction(SPISettings){offset=-1;}
  void transfer(uint8_t value){
    if(offset<0)full=value&1;
    else if(full && offset<240*52){
      int col=offset%52;
      if(col==0)row=value-1;
      else if(col<=50 && row>=0 && row<240)host::lcd[row][col-1]=value;
    }
    ++offset;
  }
  void endTransaction(){}
} SPI;
