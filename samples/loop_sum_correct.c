// SV-COMP style correctness benchmark: triangular sum
extern void abort(void);
extern int __VERIFIER_nondet_int(void);
void reach_error() { abort(); }

void __VERIFIER_assert(int cond) {
    if (!cond) {
        reach_error();
    }
}

int main(void) {
    int n = __VERIFIER_nondet_int();
    if (n < 0 || n > 1000) {
        return 0;
    }

    int i = 0;
    long long sum = 0;

    while (i < n) {
        i = i + 1;
        sum = sum + i;
    }

    __VERIFIER_assert(2 * sum == (long long)n * (n + 1));
    return 0;
}
