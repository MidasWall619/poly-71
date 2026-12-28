#pragma once
#include <stdint.h>
#include <string>
#include <vector>
#define HIGH 1
#define LOW 0
#define INPUT 0
#define OUTPUT 1
#define INPUT_PULLUP 2
void pinMode(uint8_t, uint8_t);
int digitalRead(uint8_t);
void digitalWrite(uint8_t, uint8_t);
unsigned long micros();
unsigned long millis();
void delayMicroseconds(unsigned int);
struct SerialT { int available(); int read(); void write(uint8_t); void print(const char*); void begin(long){} };
extern SerialT Serial;
