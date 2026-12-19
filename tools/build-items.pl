#!/usr/bin/perl
# يولّد supabase/004_items.sql من photos.js و questions.js وقوائم js/check.js.
# شغّله من مجلد الموقع:  perl tools/build-items.pl
use strict; use warnings; use utf8;
use JSON::PP; use Unicode::Normalize;
binmode STDOUT, ':utf8';
sub slurp { open my $f, '<:encoding(UTF-8)', $_[0] or die "$_[0]: $!"; local $/; my $s = <$f>; $s =~ s/\r//g; $s }

sub words {
  my $s = NFD(lc $_[0]);
  $s =~ s/[\x{0300}-\x{036f}\x{064b}-\x{065f}\x{0670}\x{0640}]//g;
  $s =~ tr/ٱىة٠١٢٣٤٥٦٧٨٩/ايه0123456789/;
  map { $_ eq 'طايره' ? 'طياره' : $_ }
  map { length > 3 && /^ال/ ? substr($_, 2) : $_ }
  grep { length } split /[\s\-_.,،؛:!?؟"'()\/]+/, $s;
}
sub distance {
  my ($x, $y) = map { [split //] } @_;
  my @row = 0 .. @$y;
  for my $i (1 .. @$x) {
    my $prev = $row[0]; $row[0] = $i;
    for my $j (1 .. @$y) {
      my $keep = $row[$j];
      my ($m) = sort { $a <=> $b } $row[$j] + 1, $row[$j-1] + 1, $prev + ($x->[$i-1] eq $y->[$j-1] ? 0 : 1);
      $row[$j] = $m; $prev = $keep;
    }
  }
  $row[-1];
}

my $check = slurp('js/check.js');
my %never = map { $_ => 1 } words(($check =~ /NEVER_ALONE = set\(`(.*?)`/s)[0]);
my %desc  = map { $_ => 1 } words(($check =~ /DESCRIPTION = set\(`(.*?)`/s)[0]);

my @rows;
(my $p = slurp('games/photos/photos.js')) =~ s/^.*?PHOTO_CATS\s*=\s*//s; $p =~ s/;\s*$//;
for my $cat (@{ JSON::PP->new->relaxed->decode($p) }) {
  for my $it (@{ $cat->{items} }) {
    (my $id = $it->{src}) =~ s{^images/|\.jpg$}{}g;
    (my $main = $it->{a}) =~ s/\(.*?\)/ /g;
    my @ar = ($main, $it->{a} =~ /\((.*?)\)/g);
    my (%fuzzy, %exact);
    $fuzzy{ join '', words($_) } = 1 for @ar;
    if ($it->{wiki}) { (my $w = $it->{wiki}) =~ s/\(.*?\)/ /g; $fuzzy{ join '', words($w) } = 1 }
    for my $answer (@ar) {
      my @w = words($answer); next if @w < 2;
      my $total = length join '', @w;
      for my $i (0 .. $#w) {
        my $x = $w[$i];
        unless ($never{$x} || ($i && $desc{$x}) || (length $x < 3 && $x ne 'دب')) {
          my $risky = grep { distance($x, $_) <= 2 } keys %never;
          (length $x >= 5 && !$risky ? \%fuzzy : \%exact)->{$x} = 1;
        }
        for my $j ($i + 1 .. $#w) {
          my $part = join '', @w[$i .. $j];
          $fuzzy{$part} = 1 if length($part) / $total >= .5;
        }
      }
    }
    delete $fuzzy{''}; delete $exact{$_} for keys %fuzzy;
    push @rows, ['photos', $id, $it->{a}, [sort keys %fuzzy], [sort keys %exact]];
  }
}
(my $q = slurp('games/quiz/questions.js')) =~ s/^.*?QUIZ_CATS\s*=\s*//s; $q =~ s/;\s*$//;
$q =~ s/([{,]\s*)(id|name|emoji|items):/$1"$2":/g;
for my $cat (@{ JSON::PP->new->relaxed->decode($q) }) {
  my $n = 0;
  push @rows, ['quiz', $cat->{id} . '-' . $n++, $_->[1], [], []] for @{ $cat->{items} };
}

sub q1 { (my $s = $_[0]) =~ s/'/''/g; "'$s'" }
sub arr { @{$_[0]} ? 'array[' . join(',', map { q1($_) } @{$_[0]}) . ']' : "'{}'" }
print "-- مولّد من tools/build-items.pl، لا تعدّله بيدك.\n";
print "insert into public.game_items (game, id, answer, fuzzy, exact) values\n";
print join(",\n", map { '(' . join(',', q1($_->[0]), q1($_->[1]), q1($_->[2]), arr($_->[3]), arr($_->[4])) . ')' } @rows);
print "\non conflict (game, id) do update set answer = excluded.answer, fuzzy = excluded.fuzzy, exact = excluded.exact, active = true;\n";
