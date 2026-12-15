// Float and double maths go through the RP2040 boot ROM; print known results.
volatile float a = 2.0f, b = 3.0f;
volatile double c = 2.0, d = 3.0;

void setup() {
  Serial1.begin(115200);
  Serial1.println(a / b, 6);
  Serial1.println(sqrtf(a), 6);
  Serial1.println(sinf(a), 6);
  Serial1.println(expf(a), 4);
  Serial1.println((int)(b * -1.5f));
  Serial1.println(c / d, 10);
  Serial1.println(sqrt(c), 10);
  Serial1.println(cos(d), 10);
  Serial1.println(log(d), 10);
  Serial1.println(atan2(c, d), 10);
  Serial1.println((long)(d * 1e9));
  Serial1.println("done");
}

void loop() {}
