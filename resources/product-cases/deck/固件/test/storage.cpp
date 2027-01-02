#include "../src/config.h"
#include <assert.h>
struct Preferences {
 Config banks[2]={};bool fail=false;
 bool begin(const char*,bool,const char*){return true;}
 uint8_t getUChar(const char*,int){return 0;}
 size_t getBytesLength(const char*){return sizeof(Config);}
 size_t getBytes(const char* k,Config* dest,size_t n){memcpy(dest,banks+(k[4]-'0'),n);return n;}
 size_t putBytes(const char* k,const Config* src,size_t n){
  if(fail)n/=2;memcpy(banks+(k[4]-'0'),src,n);return n;
 }
};
struct CDC{
 const char* input="";bool online=true;int errors=0;
 int available(){return *input!=0;}
 int read(){return *input++;}
 operator bool(){return online;}
 void println(const char* s){if(!strcmp(s,"ERR"))errors++;}
}port;
#include "../src/storage.h"
void diagnostics(){}
void cancelOutput(){player.clear();}
void feed(const char*s,unsigned t){port.input=s;while(port.available())exchange(true,t);}
int main(){
 loadConfig();assert(bank==-1&&cfg.bright==28);
 feed("BEGIN\nPOWER 25 300 44 0\nCOMMIT\n",1);assert(cfg.bright==44&&bank==0);
 feed("BEGIN\nPOWER 25 300 45 0\nCOMMIT\n",2);assert(cfg.bright==45&&bank==1);
 nv.fail=true;feed("BEGIN\nPOWER 25 300 99 0\nCOMMIT\n",3);assert(port.errors==1&&cfg.bright==45);
 loadConfig();assert(bank==1&&cfg.bright==45);nv.fail=false;
 feed("BEGIN\nSET 1 1 HELLO 1 1",4);exchange(false,5);feed(" 4\nCOMMIT\n",6);assert(bank==1&&!editing);
 feed("BEGIN\nPOWER 10 60 15 0\n",7);exchange(true,15008);assert(!editing&&cfg.bright==45);
 char bad[700];memset(bad,'A',698);bad[698]='\n';bad[699]=0;
 feed("BEGIN\n",16000);feed(bad,16001);assert(!editing);
 feed("DEFAULT\nCOMMIT\n",16002);assert(cfg.bright==28&&bank==0);
 for(int i=0;i<10;i++){loadConfig();assert(cfg.bright==28&&bank==0&&valid(cfg));}
 puts("PASS real storage parser with mock NVS and CDC: dual bank, torn write, reconnect, timeout, overflow, defaults, ten reloads");
}
