// SV-COMP style benchmark: weak/broken loop invariant demo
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
    if (n <= 0 || n > 500) {
        return 0;
    }

    int i = 0;
    int sum = 0;
    int max_seen = 0;

    while (i < n) {
        sum = sum + i;
        if (i > max_seen) {
            max_seen = i;
        }
        i = i + 1;
    }

    __VERIFIER_assert(sum == (n * (n - 1)) / 2 && max_seen == n - 1);
    return 0;
}
