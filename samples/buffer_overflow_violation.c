// SV-COMP style violation benchmark: off-by-one buffer access
extern void abort(void);
extern int __VERIFIER_nondet_int(void);
void reach_error() { abort(); }

int check_and_write(int idx, int val) {
    int buf[8];
    if (idx < 0) {
        return -1;
    }
    if (idx > 8) {
        return -1;
    }
    if (idx == 8) {
        reach_error();
    }
    buf[idx] = val;
    return buf[idx];
}

int main(void) {
    int index = __VERIFIER_nondet_int();
    int value = __VERIFIER_nondet_int();
    int res = check_and_write(index, value);
    return res;
}
