import unittest,math
from server import Room, Player,blocked,clear

class Duel(unittest.TestCase):
    def setUp(self):
        self.room=Room()
        self.a,self.b=Player(None,0,1),Player(None,1,0)
        self.room.players={0:self.a,1:self.b}

    def test_cover(self):
        self.assertTrue(blocked(0,0))
        self.assertFalse(clear(0,19,0,-1,38))
        self.a.fire=True
        self.room.tick(4,.02)
        self.assertEqual(self.b.hp,100)
        self.assertEqual(self.a.ammo[0],23)

    def test_match(self):
        for n in range(5):
            now=20*n+10
            self.a.x=self.b.x=0
            self.a.z=9
            self.b.z=6
            self.a.weapon=4
            self.a.fire=True
            for t in [0,.3,.6]:
                self.room.tick(now+t,.02)
            self.assertEqual(self.b.hp,0)
            self.assertEqual(self.a.score,n+1)
            self.assertEqual(self.room.winner,0)
            self.room.tick(now+7,.02)
            self.assertEqual(self.b.hp,100)
        self.assertEqual(self.a.score,0)

    def test_refill(self):
        self.a.weapon=4
        self.a.ammo[4]=0
        self.a.refill(1)
        self.a.move(.01,2)
        self.assertEqual(self.a.ammo[4],0)
        self.a.move(.01,3)
        self.assertEqual(self.a.ammo[4],9)

    def test_spawn(self):
        for p in [self.a,self.b]:
            self.assertFalse(blocked(p.x,p.z))
            p.dz=-1 if p.side else 1
            for i in range(200):p.move(.02,i)
            self.assertLess(abs(p.z),21.5)

if __name__=='__main__':unittest.main()
